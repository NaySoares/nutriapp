import {
  MENSAGEM_TEXTO_MAX,
  mensagemInputSchema,
  nomeComPrefixo,
  type MensagemPaciente,
  type MensagensResponse,
  type PacienteAppPerfilResponse,
} from "@salgaapp/shared";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  apiEnviarMensagem,
  apiMensagens,
  ehSessaoExpirada,
  mensagemAmigavel,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
  CartaoAviso,
  Marca,
  Tela,
} from "../componentes/base";
import { tema } from "../tema";
import { textosMensagens } from "../textos";

/**
 * Caixa de correios com a nutricionista (pacote 9 — ver
 * docs/decisoes.md). Hierarquia simples (revenue-centric-design:
 * informar num relance, uma ação principal): título, com quem é a
 * conversa, aviso de que não é urgência sempre visível, histórico e
 * o campo de escrever. Resposta imediata ao toque (apple-design) e
 * nenhum controle morto: enviar valida antes, erro tem tentar de
 * novo.
 *
 * Atendimento pausado: o histórico continua para reler e só o envio
 * pausa — o campo some e entra o aviso acolhedor, sem motivo
 * financeiro (decisão de 2026-12-19). A API recusa o envio do mesmo
 * jeito, para nenhum cliente furar a pausa.
 */

function formatarQuando(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Bolha({
  mensagem,
  nomeNutricionista,
}: {
  mensagem: MensagemPaciente;
  nomeNutricionista: string;
}) {
  const minha = mensagem.autor === "paciente";
  return (
    <View
      style={[estilos.bolhaLinha, minha ? estilos.bolhaMinha : estilos.bolhaDela]}
    >
      <View
        style={[
          estilos.bolha,
          minha ? estilos.bolhaMinhaFundo : estilos.bolhaDelaFundo,
        ]}
      >
        <Text style={estilos.bolhaAutor}>
          {minha ? textosMensagens.voce : nomeNutricionista}{" "}
          <Text style={estilos.bolhaQuando}>
            · {formatarQuando(mensagem.criadoEm)}
          </Text>
        </Text>
        <Text style={estilos.bolhaTexto}>{mensagem.texto}</Text>
        {minha ? (
          <Text style={estilos.bolhaLeitura}>
            {mensagem.lidaEm ? textosMensagens.lida : textosMensagens.naoLida}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function TelaMensagens({
  perfil,
  aoVoltar,
}: {
  perfil: PacienteAppPerfilResponse;
  aoVoltar: () => void;
}) {
  const { tokenValido } = useAutenticacao();
  const [dados, setDados] = useState<MensagensResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [erroCampo, setErroCampo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const pausado = perfil.atendimento.estado === "pausado";
  const nomeNutricionista = nomeComPrefixo(
    perfil.nutricionista.nome,
    perfil.nutricionista.prefixoNome,
  );

  // Busca da caixa: o carregamento é ligado por quem tenta de novo;
  // o efeito só fala com a API e grava o resultado (padrão do diário).
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let ativo = true;
    tokenValido()
      .then((token) => {
        if (!token) throw new Error(textosMensagens.sessaoExpirou);
        return apiMensagens(token);
      })
      .then((resultado) => {
        if (ativo) setDados(resultado);
      })
      .catch((falha: unknown) => {
        if (!ativo) return;
        setErro(
          ehSessaoExpirada(falha)
            ? textosMensagens.sessaoExpirou
            : mensagemAmigavel(falha, textosMensagens.erroCarregar),
        );
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [tentativa, tokenValido]);

  const tentarDeNovo = useCallback(() => {
    setCarregando(true);
    setErro(null);
    setTentativa((atual) => atual + 1);
  }, []);

  async function enviar() {
    // Validação antes do loading (mesma regra da API, no shared).
    const input = mensagemInputSchema.safeParse({ texto });
    if (!input.success) {
      setErroCampo(
        input.error.issues[0]?.message ?? textosMensagens.textoVazio,
      );
      return;
    }
    setErroCampo(null);
    setEnviado(false);
    setEnviando(true);
    try {
      const token = await tokenValido();
      if (!token) throw new Error(textosMensagens.sessaoExpirou);
      setDados(await apiEnviarMensagem(token, input.data.texto));
      setTexto("");
      setEnviado(true);
    } catch (falha) {
      setErro(
        ehSessaoExpirada(falha)
          ? textosMensagens.sessaoExpirou
          : mensagemAmigavel(falha, textosMensagens.erroCarregar),
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela>
      <Marca />
      <Text style={estilos.titulo}>{textosMensagens.titulo}</Text>
      <Text style={estilos.descricao}>
        {textosMensagens.descricao(nomeNutricionista)}
      </Text>

      <CartaoAviso
        titulo={textosMensagens.avisoNaoUrgenciaTitulo}
        descricao={textosMensagens.avisoNaoUrgencia}
      />

      {erro ? <AvisoErro mensagem={erro} /> : null}

      {carregando ? (
        <Text style={estilos.estado}>{textosMensagens.carregando}</Text>
      ) : dados ? (
        <>
          {dados.naoLidas > 0 ? (
            <Text style={estilos.novas}>
              {textosMensagens.novas(dados.naoLidas)}
            </Text>
          ) : null}
          {dados.mensagens.length === 0 ? (
            <View style={estilos.vazio}>
              <Text style={estilos.vazioTitulo}>
                {textosMensagens.vazioTitulo}
              </Text>
              <Text style={estilos.vazioDescricao}>
                {textosMensagens.vazioDescricao}
              </Text>
            </View>
          ) : (
            <View style={estilos.historico}>
              {dados.mensagens.map((mensagem) => (
                <Bolha
                  key={mensagem.id}
                  mensagem={mensagem}
                  nomeNutricionista={nomeNutricionista}
                />
              ))}
            </View>
          )}
        </>
      ) : (
        <BotaoSecundario
          titulo={textosMensagens.tentarDeNovo}
          aoPressionar={tentarDeNovo}
        />
      )}

      {pausado ? (
        <CartaoAviso
          titulo={textosMensagens.pausadoTitulo}
          descricao={textosMensagens.pausadoDescricao}
        />
      ) : (
        <View style={estilos.compositor}>
          <CampoTexto
            erro={erroCampo}
            maxLength={MENSAGEM_TEXTO_MAX}
            multiline
            onChangeText={(valor) => {
              setTexto(valor);
              setErroCampo(null);
              setEnviado(false);
            }}
            placeholder={textosMensagens.exemploTexto}
            rotulo={textosMensagens.rotuloTexto}
            value={texto}
          />
          {enviado ? (
            <Text style={estilos.enviado}>{textosMensagens.enviado}</Text>
          ) : null}
          <BotaoPrimario
            aoPressionar={() => void enviar()}
            desabilitado={enviando}
            titulo={enviando ? textosMensagens.enviando : textosMensagens.enviar}
          />
        </View>
      )}

      <BotaoSecundario titulo={textosMensagens.voltar} aoPressionar={aoVoltar} />
    </Tela>
  );
}

const estilos = StyleSheet.create({
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.titulo,
    fontWeight: "700",
    lineHeight: 34,
    letterSpacing: -0.4,
    marginBottom: tema.espacamentos.pequeno,
  },
  descricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    marginBottom: tema.espacamentos.grande,
  },
  estado: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    marginBottom: tema.espacamentos.grande,
  },
  novas: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    marginBottom: tema.espacamentos.medio,
  },
  vazio: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.grande,
  },
  vazioTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "600",
    marginBottom: 4,
  },
  vazioDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  historico: {
    gap: tema.espacamentos.pequeno,
    marginBottom: tema.espacamentos.grande,
  },
  bolhaLinha: { flexDirection: "row" },
  bolhaMinha: { justifyContent: "flex-end" },
  bolhaDela: { justifyContent: "flex-start" },
  bolha: {
    maxWidth: "85%",
    borderRadius: tema.raios.cartao,
    borderWidth: 1,
    paddingHorizontal: tema.espacamentos.medio,
    paddingVertical: tema.espacamentos.pequeno,
  },
  bolhaMinhaFundo: {
    backgroundColor: tema.cores.primariaSuave,
    borderColor: tema.cores.borda,
  },
  bolhaDelaFundo: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
  },
  bolhaAutor: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    marginBottom: 2,
  },
  bolhaQuando: {
    color: tema.cores.textoSuave,
    fontWeight: "400",
  },
  bolhaTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  bolhaLeitura: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    marginTop: 4,
  },
  compositor: { marginBottom: tema.espacamentos.medio },
  enviado: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
});
