import {
  dentroDoSilencio,
  type PreferenciasNotificacaoPaciente,
  type TipoNotificacaoPaciente,
} from "@salgaapp/shared";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  apiNotificacoes,
  apiRegistrarDispositivo,
  apiRemoverDispositivo,
  apiSalvarPreferenciasNotificacao,
  ErroApi,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
  Marca,
  Tela,
} from "../componentes/base";
import {
  ativarAvisosNesteAparelho,
  guardarTokenPush,
  lerTokenPushGuardado,
  limparTokenPushGuardado,
  permissaoDeAvisos,
  projectIdDoApp,
} from "../notificacoes";
import {
  decidirEstadoAparelho,
  horarioValido,
  normalizarHorario,
  type EstadoAparelho,
} from "../notificacoes-regras";
import { tema } from "../tema";
import { textosNotificacoes } from "../textos";

/**
 * Avisos do paciente (pacote 10 — ver docs/decisoes.md).
 *
 * Padrão visual do SalgaApp traduzido para o aplicativo (mesma
 * identidade da web: cartões brancos com borda suave sobre o fundo
 * claro — o `.panel` do site —, título de seção em destaque,
 * subtítulo explicando em uma frase e respiro entre blocos), com a
 * hierarquia do revenue-centric-design: a ação principal primeiro
 * (ativar neste aparelho), depois um bloco por decisão, sem monte
 * de controles soltos. Apple-design: interruptor responde na hora,
 * botão reage ao toque, nenhum controle morto — horário inválido ou
 * dentro do silêncio é apontado no campo antes de salvar, e o
 * estado do aparelho é dito com todas as letras (inclusive quando
 * o envio ainda depende da publicação nas lojas).
 *
 * A permissão do sistema só é pedida no toque em ativar. Desligar
 * um tipo não apaga dado nenhum. Atendimento pausado não bloqueia
 * esta tela: os avisos são do paciente, como diário e metas.
 */

const TIPOS: TipoNotificacaoPaciente[] = [
  "consulta",
  "refeicao",
  "metas",
  "mensagens",
];

function LinhaInterruptor({
  rotulo,
  descricao,
  valor,
  aoMudar,
}: {
  rotulo: string;
  descricao: string;
  valor: boolean;
  aoMudar: (valor: boolean) => void;
}) {
  return (
    <View style={estilos.linhaInterruptor}>
      <View style={estilos.linhaTexto}>
        <Text style={estilos.linhaRotulo}>{rotulo}</Text>
        <Text style={estilos.linhaDescricao}>{descricao}</Text>
      </View>
      <Switch
        accessibilityLabel={rotulo}
        onValueChange={aoMudar}
        thumbColor={tema.cores.superficie}
        trackColor={{
          false: tema.cores.borda,
          true: tema.cores.primaria,
        }}
        value={valor}
      />
    </View>
  );
}

export function TelaNotificacoes({ aoVoltar }: { aoVoltar: () => void }) {
  const { accessToken } = useAutenticacao();
  const [preferencias, setPreferencias] =
    useState<PreferenciasNotificacaoPaciente | null>(null);
  const [totalAparelhos, setTotalAparelhos] = useState(0);
  const [estadoAparelho, setEstadoAparelho] =
    useState<EstadoAparelho>("nao_ativado");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [ativando, setAtivando] = useState(false);
  const [errosCampo, setErrosCampo] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const token = accessToken();
    if (!token) {
      setCarregando(false);
      return;
    }
    try {
      const [dados, permissao, tokenGuardado] = await Promise.all([
        apiNotificacoes(token),
        permissaoDeAvisos(),
        lerTokenPushGuardado(),
      ]);
      setPreferencias(dados.preferencias);
      setTotalAparelhos(dados.dispositivos.total);
      setEstadoAparelho(
        decidirEstadoAparelho({
          permissao,
          projectId: projectIdDoApp(),
          tokenGuardado,
        }),
      );
      setErro(null);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi
          ? reason.message
          : textosNotificacoes.erroCarregar,
      );
    } finally {
      setCarregando(false);
    }
  }, [accessToken]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const token = accessToken();
      if (!token) {
        if (ativo) setCarregando(false);
        return;
      }
      try {
        const [dados, permissao, tokenGuardado] = await Promise.all([
          apiNotificacoes(token),
          permissaoDeAvisos(),
          lerTokenPushGuardado(),
        ]);
        if (!ativo) return;
        setPreferencias(dados.preferencias);
        setTotalAparelhos(dados.dispositivos.total);
        setEstadoAparelho(
          decidirEstadoAparelho({
            permissao,
            projectId: projectIdDoApp(),
            tokenGuardado,
          }),
        );
      } catch (reason) {
        if (ativo) {
          setErro(
            reason instanceof ErroApi
              ? reason.message
              : textosNotificacoes.erroCarregar,
          );
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [accessToken]);

  function mudar<K extends keyof PreferenciasNotificacaoPaciente>(
    campo: K,
    valor: PreferenciasNotificacaoPaciente[K],
  ) {
    setSalvo(false);
    setPreferencias((atual) =>
      atual ? { ...atual, [campo]: valor } : atual,
    );
  }

  async function ativar() {
    const token = accessToken();
    if (!token || ativando) return;
    setAtivando(true);
    setErro(null);
    try {
      const resultado = await ativarAvisosNesteAparelho();
      if (resultado.estado === "registrado") {
        const dados = await apiRegistrarDispositivo(
          token,
          resultado.token,
          resultado.plataforma,
        );
        await guardarTokenPush(resultado.token);
        setTotalAparelhos(dados.dispositivos.total);
        setEstadoAparelho("registrado");
      } else {
        setEstadoAparelho(resultado.estado);
      }
    } catch (reason) {
      setErro(
        reason instanceof ErroApi
          ? reason.message
          : textosNotificacoes.aparelho.indisponivel,
      );
    } finally {
      setAtivando(false);
    }
  }

  async function desativar() {
    const token = accessToken();
    const tokenGuardado = await lerTokenPushGuardado();
    if (!token || !tokenGuardado || ativando) return;
    setAtivando(true);
    setErro(null);
    try {
      const dados = await apiRemoverDispositivo(token, tokenGuardado);
      await limparTokenPushGuardado();
      setTotalAparelhos(dados.dispositivos.total);
      setEstadoAparelho("nao_ativado");
    } catch (reason) {
      setErro(
        reason instanceof ErroApi
          ? reason.message
          : textosNotificacoes.erroSalvar,
      );
    } finally {
      setAtivando(false);
    }
  }

  async function salvar() {
    const token = accessToken();
    if (!token || !preferencias || salvando) return;
    // Normaliza e valida antes de qualquer envio/loading.
    const normalizadas: PreferenciasNotificacaoPaciente = {
      ...preferencias,
      silencioInicio: normalizarHorario(preferencias.silencioInicio),
      silencioFim: normalizarHorario(preferencias.silencioFim),
      horarioRefeicao: normalizarHorario(preferencias.horarioRefeicao),
      horarioMetas: normalizarHorario(preferencias.horarioMetas),
    };
    const erros: Record<string, string> = {};
    for (const campo of [
      "silencioInicio",
      "silencioFim",
      "horarioRefeicao",
      "horarioMetas",
    ] as const) {
      if (!horarioValido(normalizadas[campo])) {
        erros[campo] = textosNotificacoes.horarios.horarioInvalido;
      }
    }
    if (
      normalizadas.silencioAtivo &&
      normalizadas.silencioInicio === normalizadas.silencioFim &&
      !erros.silencioFim
    ) {
      erros.silencioFim = textosNotificacoes.silencio.inicioIgualFim;
    }
    if (
      normalizadas.refeicao &&
      !erros.horarioRefeicao &&
      dentroDoSilencio(normalizadas, normalizadas.horarioRefeicao)
    ) {
      erros.horarioRefeicao = textosNotificacoes.horarios.dentroDoSilencio;
    }
    if (
      normalizadas.metas &&
      !erros.horarioMetas &&
      dentroDoSilencio(normalizadas, normalizadas.horarioMetas)
    ) {
      erros.horarioMetas = textosNotificacoes.horarios.dentroDoSilencio;
    }
    setPreferencias(normalizadas);
    setErrosCampo(erros);
    if (Object.keys(erros).length > 0) return;

    setSalvando(true);
    setErro(null);
    setSalvo(false);
    try {
      const dados = await apiSalvarPreferenciasNotificacao(
        token,
        normalizadas,
      );
      setPreferencias(dados.preferencias);
      setTotalAparelhos(dados.dispositivos.total);
      setSalvo(true);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi
          ? reason.message
          : textosNotificacoes.erroSalvar,
      );
    } finally {
      setSalvando(false);
    }
  }

  const textoAparelho =
    estadoAparelho === "registrado"
      ? textosNotificacoes.aparelho.registrado
      : estadoAparelho === "permissao_negada"
        ? textosNotificacoes.aparelho.permissaoNegada
        : estadoAparelho === "sem_projeto"
          ? textosNotificacoes.aparelho.semProjeto
          : estadoAparelho === "indisponivel"
            ? textosNotificacoes.aparelho.indisponivel
            : textosNotificacoes.aparelho.naoAtivado;

  return (
    <Tela>
      <Marca />
      <Pressable
        accessibilityRole="button"
        onPress={aoVoltar}
        style={({ pressed }) => [estilos.voltar, pressed && estilos.pressionado]}
      >
        <Text style={estilos.voltarTexto}>‹ {textosNotificacoes.voltar}</Text>
      </Pressable>
      <Text style={estilos.titulo}>{textosNotificacoes.titulo}</Text>
      <Text style={estilos.descricao}>{textosNotificacoes.descricao}</Text>

      {carregando ? (
        <Text style={estilos.textoSuave}>{textosNotificacoes.carregando}</Text>
      ) : erro && !preferencias ? (
        <>
          <AvisoErro mensagem={erro} />
          <BotaoPrimario
            titulo={textosNotificacoes.tentarDeNovo}
            aoPressionar={() => {
              setCarregando(true);
              void carregar();
            }}
          />
        </>
      ) : preferencias ? (
        <>
          {erro ? <AvisoErro mensagem={erro} /> : null}

          {/* Ação principal primeiro: ativar neste aparelho. */}
          <View style={estilos.cartao}>
            <Text style={estilos.secaoTitulo}>
              {textosNotificacoes.aparelho.titulo}
            </Text>
            <Text style={estilos.secaoDescricao}>{textoAparelho}</Text>
            {totalAparelhos > 0 ? (
              <Text style={estilos.estado}>
                {textosNotificacoes.aparelho.outrosAparelhos(totalAparelhos)}
              </Text>
            ) : null}
            {estadoAparelho === "registrado" ? (
              <BotaoSecundario
                titulo={
                  ativando
                    ? textosNotificacoes.aparelho.desativando
                    : textosNotificacoes.aparelho.botaoDesativar
                }
                desabilitado={ativando}
                aoPressionar={() => void desativar()}
              />
            ) : (
              <BotaoPrimario
                titulo={
                  ativando
                    ? textosNotificacoes.aparelho.ativando
                    : textosNotificacoes.aparelho.botaoAtivar
                }
                desabilitado={ativando}
                aoPressionar={() => void ativar()}
              />
            )}
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.secaoTitulo}>
              {textosNotificacoes.tipos.titulo}
            </Text>
            <Text style={estilos.secaoDescricao}>
              {textosNotificacoes.tipos.descricao}
            </Text>
            {TIPOS.map((tipo) => (
              <LinhaInterruptor
                key={tipo}
                rotulo={textosNotificacoes.tipos[tipo].rotulo}
                descricao={textosNotificacoes.tipos[tipo].descricao}
                valor={preferencias[tipo]}
                aoMudar={(valor) => mudar(tipo, valor)}
              />
            ))}
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.secaoTitulo}>
              {textosNotificacoes.silencio.titulo}
            </Text>
            <Text style={estilos.secaoDescricao}>
              {textosNotificacoes.silencio.descricao}
            </Text>
            <LinhaInterruptor
              rotulo={textosNotificacoes.silencio.rotuloAtivo}
              descricao=""
              valor={preferencias.silencioAtivo}
              aoMudar={(valor) => mudar("silencioAtivo", valor)}
            />
            {preferencias.silencioAtivo ? (
              <View style={estilos.horariosLinha}>
                <View style={estilos.horarioCampo}>
                  <CampoTexto
                    rotulo={textosNotificacoes.silencio.rotuloInicio}
                    erro={errosCampo.silencioInicio ?? null}
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                    placeholder="22:00"
                    value={preferencias.silencioInicio}
                    onChangeText={(valor) => mudar("silencioInicio", valor)}
                  />
                </View>
                <View style={estilos.horarioCampo}>
                  <CampoTexto
                    rotulo={textosNotificacoes.silencio.rotuloFim}
                    erro={errosCampo.silencioFim ?? null}
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                    placeholder="07:00"
                    value={preferencias.silencioFim}
                    onChangeText={(valor) => mudar("silencioFim", valor)}
                  />
                </View>
              </View>
            ) : null}
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.secaoTitulo}>
              {textosNotificacoes.horarios.titulo}
            </Text>
            <Text style={estilos.secaoDescricao}>
              {textosNotificacoes.horarios.descricao}
            </Text>
            <View style={estilos.horariosLinha}>
              <View style={estilos.horarioCampo}>
                <CampoTexto
                  rotulo={textosNotificacoes.horarios.rotuloRefeicao}
                  erro={errosCampo.horarioRefeicao ?? null}
                  keyboardType="numbers-and-punctuation"
                  maxLength={5}
                  placeholder="12:00"
                  value={preferencias.horarioRefeicao}
                  onChangeText={(valor) => mudar("horarioRefeicao", valor)}
                />
              </View>
              <View style={estilos.horarioCampo}>
                <CampoTexto
                  rotulo={textosNotificacoes.horarios.rotuloMetas}
                  erro={errosCampo.horarioMetas ?? null}
                  keyboardType="numbers-and-punctuation"
                  maxLength={5}
                  placeholder="19:00"
                  value={preferencias.horarioMetas}
                  onChangeText={(valor) => mudar("horarioMetas", valor)}
                />
              </View>
            </View>
          </View>

          {salvo ? (
            <Text accessibilityRole="alert" style={estilos.salvo}>
              {textosNotificacoes.salvo}
            </Text>
          ) : null}
          <BotaoPrimario
            titulo={
              salvando
                ? textosNotificacoes.salvando
                : textosNotificacoes.salvar
            }
            desabilitado={salvando}
            aoPressionar={() => void salvar()}
          />
        </>
      ) : null}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  voltar: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  voltarTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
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
  textoSuave: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
  },
  // Cartão no padrão .panel do site: superfície branca, borda suave,
  // raio de cartão e respiro entre blocos.
  cartao: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  secaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  secaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 19,
    marginBottom: tema.espacamentos.medio,
  },
  estado: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    lineHeight: 19,
  },
  linhaInterruptor: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.medio,
    minHeight: 52,
    paddingVertical: tema.espacamentos.pequeno,
  },
  linhaTexto: { flex: 1 },
  linhaRotulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    marginBottom: 2,
  },
  linhaDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 19,
  },
  horariosLinha: {
    flexDirection: "row",
    gap: tema.espacamentos.medio,
  },
  horarioCampo: { flex: 1 },
  salvo: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: tema.espacamentos.pequeno,
  },
});
