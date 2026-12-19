import type { PacienteAppPerfilResponse } from "@salgaapp/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  apiLogin,
  apiLogout,
  apiPerfil,
  apiRefresh,
  apiRemoverDispositivo,
  ErroApi,
} from "./api";
import {
  gravarSessaoSalva,
  lerSessaoSalva,
  lerTokenPushGuardado,
  limparSessaoSalva,
  limparTokenPushGuardado,
  montarSessaoSalva,
  type SessaoSalva,
} from "./sessao";

/**
 * Estado de acesso do paciente: sessão persistida no armazenamento
 * seguro, perfil/vínculo mínimo da API (nome, nutricionista,
 * pendências do primeiro acesso e estado do atendimento).
 *
 * Ao abrir, se há sessão salva, o perfil é conferido na API — com
 * refresh (rotação) quando o access token venceu ou a API responde
 * 401. Sessão inválida/revogada limpa o aparelho e volta ao login,
 * sem mensagem que revele o motivo.
 */

export type EstadoAcesso =
  | { tipo: "carregando" }
  | { tipo: "deslogado" }
  | { tipo: "logado"; perfil: PacienteAppPerfilResponse };

type Autenticacao = {
  estado: EstadoAcesso;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => Promise<void>;
  /** Recarrega o perfil (depois de trocar a senha/consentir). */
  recarregarPerfil: () => Promise<void>;
  /** Access token vigente para as chamadas das próximas telas. */
  accessToken: () => string | null;
  /**
   * Access token válido para chamar a API, renovando (refresh com
   * rotação) quando o atual venceu. Null = sessão não vale mais.
   */
  tokenValido: () => Promise<string | null>;
  /**
   * Executa uma chamada autenticada renovando a sessão uma vez se o
   * access token tiver vencido no meio do uso (401): refresh com
   * rotação e nova tentativa, sem jogar o paciente para o login.
   */
  comAccessToken: <T>(chamada: (accessToken: string) => Promise<T>) => Promise<T>;
};

const Contexto = createContext<Autenticacao | null>(null);

export function useAutenticacao(): Autenticacao {
  const contexto = useContext(Contexto);
  if (!contexto) {
    throw new Error("useAutenticacao fora do ProvedorAutenticacao");
  }
  return contexto;
}

export function ProvedorAutenticacao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoAcesso>({ tipo: "carregando" });
  const sessaoRef = useRef<SessaoSalva | null>(null);

  const guardarSessao = useCallback(async (sessao: SessaoSalva) => {
    sessaoRef.current = sessao;
    await gravarSessaoSalva(sessao);
  }, []);

  const encerrarLocal = useCallback(async () => {
    sessaoRef.current = null;
    await limparSessaoSalva();
    setEstado({ tipo: "deslogado" });
  }, []);

  /** Perfil com refresh quando preciso; null = sessão não vale mais. */
  const buscarPerfil = useCallback(
    async (sessao: SessaoSalva): Promise<PacienteAppPerfilResponse | null> => {
      let atual = sessao;
      if (atual.accessTokenExpiraEm <= Date.now()) {
        const renovado = await apiRefresh(atual.refreshToken);
        atual = montarSessaoSalva(renovado);
        await guardarSessao(atual);
      }
      try {
        return await apiPerfil(atual.accessToken);
      } catch (erro) {
        if (!(erro instanceof ErroApi) || erro.status !== 401) throw erro;
        const renovado = await apiRefresh(atual.refreshToken);
        const nova = montarSessaoSalva(renovado);
        await guardarSessao(nova);
        return apiPerfil(nova.accessToken);
      }
    },
    [guardarSessao],
  );

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const salva = await lerSessaoSalva();
      if (!ativo) return;
      if (!salva) {
        setEstado({ tipo: "deslogado" });
        return;
      }
      sessaoRef.current = salva;
      try {
        const perfil = await buscarPerfil(salva);
        if (!ativo) return;
        if (!perfil) {
          await encerrarLocal();
          return;
        }
        setEstado({ tipo: "logado", perfil });
      } catch (erro) {
        if (!ativo) return;
        // Sem conexão ao abrir: mantém a sessão salva para a próxima
        // tentativa, mas não finge acesso — volta ao login, onde o
        // erro de conexão aparece com clareza ao tentar entrar.
        if (erro instanceof ErroApi && erro.codigo === "SEM_CONEXAO") {
          setEstado({ tipo: "deslogado" });
          return;
        }
        await encerrarLocal();
      }
    })();
    return () => {
      ativo = false;
    };
  }, [buscarPerfil, encerrarLocal]);

  const entrar = useCallback(
    async (email: string, senha: string) => {
      const login = await apiLogin(email, senha);
      await guardarSessao(montarSessaoSalva(login));
      setEstado({
        tipo: "logado",
        perfil: {
          paciente: login.paciente,
          nutricionista: login.nutricionista,
          pendencias: login.pendencias,
          atendimento: login.atendimento,
        },
      });
    },
    [guardarSessao],
  );

  const sair = useCallback(async () => {
    const sessao = sessaoRef.current;
    // Desliga os avisos deste aparelho antes de encerrar a sessão
    // (pacote 10): push de uma conta nunca continua num aparelho
    // deslogado. Melhor esforço — falha de rede não impede sair, e
    // registrar de novo em outra conta muda o registro de conta.
    const tokenPush = await lerTokenPushGuardado();
    if (sessao?.accessToken && tokenPush) {
      try {
        await apiRemoverDispositivo(sessao.accessToken, tokenPush);
      } catch {
        // Segue saindo; o registro muda de conta no próximo ativar.
      }
    }
    await limparTokenPushGuardado();
    await apiLogout(sessao?.accessToken, sessao?.refreshToken);
    await encerrarLocal();
  }, [encerrarLocal]);

  const recarregarPerfil = useCallback(async () => {
    const sessao = sessaoRef.current;
    if (!sessao) return;
    const perfil = await buscarPerfil(sessao);
    if (!perfil) {
      await encerrarLocal();
      return;
    }
    setEstado({ tipo: "logado", perfil });
  }, [buscarPerfil, encerrarLocal]);

  const tokenValido = useCallback(async (): Promise<string | null> => {
    const sessao = sessaoRef.current;
    if (!sessao) return null;
    if (sessao.accessTokenExpiraEm > Date.now()) return sessao.accessToken;
    try {
      const renovado = await apiRefresh(sessao.refreshToken);
      const nova = montarSessaoSalva(renovado);
      await guardarSessao(nova);
      return nova.accessToken;
    } catch {
      return null;
    }
  }, [guardarSessao]);

  const comAccessToken = useCallback(
    async <T,>(chamada: (accessToken: string) => Promise<T>): Promise<T> => {
      const sessao = sessaoRef.current;
      if (!sessao) {
        throw new ErroApi(
          "NAO_AUTENTICADO",
          "Sua sessão terminou. Entre de novo para continuar.",
          401,
        );
      }
      try {
        return await chamada(sessao.accessToken);
      } catch (erro) {
        if (!(erro instanceof ErroApi) || erro.status !== 401) throw erro;
        // Access token venceu no meio do uso: renova (refresh com
        // rotação via perfil) e tenta uma vez com o token novo.
        const perfil = await buscarPerfil(sessao).catch(() => null);
        const renovada = sessaoRef.current;
        if (!perfil || !renovada || renovada.accessToken === sessao.accessToken) {
          throw erro;
        }
        setEstado({ tipo: "logado", perfil });
        return chamada(renovada.accessToken);
      }
    },
    [buscarPerfil],
  );

  const valor = useMemo<Autenticacao>(
    () => ({
      estado,
      entrar,
      sair,
      recarregarPerfil,
      accessToken: () => sessaoRef.current?.accessToken ?? null,
      tokenValido,
      comAccessToken,
    }),
    [estado, entrar, sair, recarregarPerfil, tokenValido, comAccessToken],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
