import {
  LOCAIS_LABELS,
  STATUS_AGENDAMENTO_LABELS,
  TIPOS_CONSULTA_LABELS,
  nomeComPrefixo,
  type ConsultaPaciente,
  type ConsultasPacienteResponse,
  type LocalConsultaPaciente,
  type PacienteAppPerfilResponse,
  type TipoConsultaPaciente,
} from "@salgaapp/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  apiCancelarConsulta,
  apiConsultas,
  apiConsultasHorarios,
  apiMarcarConsulta,
  apiRemarcarConsulta,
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
import { diasParaEscolher, rotuloDataConsulta } from "../consultas";
import { tema } from "../tema";
import { textosConsultas } from "../textos";

/**
 * Consultas do paciente (pacote 8 — ver docs/decisoes.md).
 * Hierarquia (revenue-centric-design, dashboards: informar num
 * relance e dirigir à ação): a próxima consulta é o destaque no
 * topo — é também o lembrete visual na tela, enquanto o aviso push
 * chega com as notificações (pacote 10) —, depois a ação de marcar
 * nova, as demais marcadas e o histórico. Resposta imediata ao
 * toque (apple-design) e nenhum controle morto: dia sem horário
 * livre explica e pede outro dia, confirmar sem horário mostra o
 * motivo, dentro do prazo explica o caminho, e na pausa marcar/
 * remarcar somem com aviso acolhedor (sem motivo financeiro),
 * mantendo as já marcadas, o histórico e o cancelar.
 */

type Formulario =
  | { modo: "marcar" }
  | { modo: "remarcar"; consulta: ConsultaPaciente };

function quando(consulta: ConsultaPaciente): string {
  return `${rotuloDataConsulta(consulta.data)} às ${consulta.horario}`;
}

export function TelaConsultas({
  perfil,
  aoVoltar,
}: {
  perfil: PacienteAppPerfilResponse;
  aoVoltar: () => void;
}) {
  const { accessToken } = useAutenticacao();
  const [dados, setDados] = useState<ConsultasPacienteResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [horarios, setHorarios] = useState<string[]>([]);
  const [carregandoHorarios, setCarregandoHorarios] = useState(false);
  const [horarioSelecionado, setHorarioSelecionado] = useState<string | null>(
    null,
  );
  const [tipo, setTipo] = useState<TipoConsultaPaciente | null>(null);
  const [local, setLocal] = useState<LocalConsultaPaciente>("consultorio");
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [confirmandoCancelarId, setConfirmandoCancelarId] = useState<
    string | null
  >(null);
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);

  const podeMarcar = perfil.atendimento.podeMarcarConsulta;
  const pausado = perfil.atendimento.estado === "pausado";

  const carregar = useCallback(async () => {
    const token = accessToken();
    if (!token) {
      setCarregando(false);
      setErro(textosConsultas.sessaoExpirou);
      return;
    }
    setErro(null);
    try {
      setDados(await apiConsultas(token));
    } catch (reason) {
      setErro(
        ehSessaoExpirada(reason)
          ? textosConsultas.sessaoExpirou
          : mensagemAmigavel(reason, textosConsultas.erroCarregar),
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
        if (ativo) {
          setCarregando(false);
          setErro(textosConsultas.sessaoExpirou);
        }
        return;
      }
      try {
        const resposta = await apiConsultas(token);
        if (ativo) setDados(resposta);
      } catch (reason) {
        if (ativo) {
          setErro(
            ehSessaoExpirada(reason)
              ? textosConsultas.sessaoExpirou
              : mensagemAmigavel(reason, textosConsultas.erroCarregar),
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

  const dias = useMemo(
    () =>
      dados
        ? diasParaEscolher({
            diasAtendimento: dados.regras.diasAtendimento,
            horizonteDias: dados.regras.horizonteDias,
          })
        : [],
    [dados],
  );

  const buscarHorarios = useCallback(
    async (data: string, remarcandoId?: string) => {
      const token = accessToken();
      if (!token) return;
      setCarregandoHorarios(true);
      setHorarioSelecionado(null);
      try {
        const resposta = await apiConsultasHorarios(
          token,
          data,
          remarcandoId,
        );
        setHorarios(resposta.horarios);
      } catch (reason) {
        setHorarios([]);
        setErro(mensagemAmigavel(reason, textosConsultas.erroCarregar));
      } finally {
        setCarregandoHorarios(false);
      }
    },
    [accessToken],
  );

  function abrirFormulario(novo: Formulario) {
    if (!dados) return;
    setSucesso(null);
    setErro(null);
    setFormulario(novo);
    setObservacao("");
    setLocal("consultorio");
    const tipos = dados.regras.tiposDisponiveis;
    setTipo(
      tipos.includes("primeira_consulta")
        ? "primeira_consulta"
        : (tipos.find((item) => item === "consulta_de_retorno") ??
          tipos[0] ??
          null),
    );
    const primeiroDia = dias[0]?.data ?? null;
    setDiaSelecionado(primeiroDia);
    if (primeiroDia) {
      void buscarHorarios(
        primeiroDia,
        novo.modo === "remarcar" ? novo.consulta.id : undefined,
      );
    }
  }

  function escolherDia(data: string) {
    setDiaSelecionado(data);
    void buscarHorarios(
      data,
      formulario?.modo === "remarcar" ? formulario.consulta.id : undefined,
    );
  }

  async function confirmarFormulario() {
    const token = accessToken();
    if (
      !token ||
      !formulario ||
      !diaSelecionado ||
      !horarioSelecionado ||
      salvando
    ) {
      return;
    }
    if (formulario.modo === "marcar" && !tipo) return;
    setSalvando(true);
    setErro(null);
    try {
      if (formulario.modo === "marcar") {
        await apiMarcarConsulta(token, {
          data: diaSelecionado,
          horario: horarioSelecionado,
          tipoConsulta: tipo!,
          local,
          observacao: observacao.trim() ? observacao.trim() : null,
        });
        setSucesso(textosConsultas.marcadaSucesso);
      } else {
        await apiRemarcarConsulta(token, formulario.consulta.id, {
          data: diaSelecionado,
          horario: horarioSelecionado,
        });
        setSucesso(textosConsultas.remarcadaSucesso);
      }
      setFormulario(null);
      await carregar();
    } catch (reason) {
      setErro(mensagemAmigavel(reason, textosConsultas.erroCarregar));
      // Horário pode ter sido ocupado: recarrega a lista do dia.
      void buscarHorarios(
        diaSelecionado,
        formulario.modo === "remarcar" ? formulario.consulta.id : undefined,
      );
    } finally {
      setSalvando(false);
    }
  }

  async function cancelar(consulta: ConsultaPaciente) {
    const token = accessToken();
    if (!token || cancelandoId) return;
    setCancelandoId(consulta.id);
    setErro(null);
    try {
      await apiCancelarConsulta(token, consulta.id);
      setConfirmandoCancelarId(null);
      setSucesso(textosConsultas.canceladaSucesso);
      await carregar();
    } catch (reason) {
      setErro(mensagemAmigavel(reason, textosConsultas.erroCarregar));
    } finally {
      setCancelandoId(null);
    }
  }

  function acoesDaConsulta(consulta: ConsultaPaciente) {
    if (confirmandoCancelarId === consulta.id) {
      return (
        <View>
          <Text style={estilos.confirmarTitulo}>
            {textosConsultas.cancelarTitulo}
          </Text>
          <Text style={estilos.cartaoDescricao}>
            {textosConsultas.cancelarDescricao(quando(consulta))}
          </Text>
          <BotaoPrimario
            titulo={
              cancelandoId === consulta.id
                ? textosConsultas.cancelando
                : textosConsultas.cancelarConfirmar
            }
            desabilitado={cancelandoId === consulta.id}
            aoPressionar={() => void cancelar(consulta)}
          />
          <BotaoSecundario
            titulo={textosConsultas.cancelarVoltar}
            desabilitado={cancelandoId === consulta.id}
            aoPressionar={() => setConfirmandoCancelarId(null)}
          />
        </View>
      );
    }
    if (!consulta.podeCancelar && !consulta.podeRemarcar) {
      return dados && dados.regras.avisoCancelamentoHoras > 0 ? (
        <Text style={estilos.cartaoDescricao}>
          {textosConsultas.dentroDoPrazo(dados.regras.avisoCancelamentoHoras)}
        </Text>
      ) : null;
    }
    return (
      <View style={estilos.acoesLinha}>
        {consulta.podeRemarcar && podeMarcar ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              abrirFormulario({ modo: "remarcar", consulta })
            }
            style={({ pressed }) => [
              estilos.acaoBotao,
              pressed && estilos.pressionado,
            ]}
          >
            <Text style={estilos.acaoTexto}>{textosConsultas.remarcar}</Text>
          </Pressable>
        ) : null}
        {consulta.podeCancelar ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirmandoCancelarId(consulta.id)}
            style={({ pressed }) => [
              estilos.acaoBotao,
              pressed && estilos.pressionado,
            ]}
          >
            <Text style={estilos.acaoTextoCancelar}>
              {textosConsultas.cancelar}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  function cartaoConsulta(consulta: ConsultaPaciente, destaque = false) {
    return (
      <View
        key={consulta.id}
        style={[estilos.cartao, destaque && estilos.cartaoDestaque]}
      >
        <Text style={destaque ? estilos.destaqueQuando : estilos.cartaoTitulo}>
          {quando(consulta)}
        </Text>
        <Text style={estilos.cartaoDescricao}>
          {TIPOS_CONSULTA_LABELS[consulta.tipoConsulta]} ·{" "}
          {LOCAIS_LABELS[consulta.local]} ·{" "}
          {textosConsultas.duracao(consulta.duracaoMin)}
        </Text>
        <Text style={estilos.status}>
          {STATUS_AGENDAMENTO_LABELS[consulta.status]}
          {destaque && consulta.status === "confirmada"
            ? ` — ${textosConsultas.confirmada}`
            : ""}
          {destaque && consulta.status === "aguardando_confirmacao"
            ? ` — ${textosConsultas.aguardandoConfirmacao}`
            : ""}
        </Text>
        {destaque && dados?.regras.lembreteAntecedenciaHoras != null ? (
          <Text style={estilos.cartaoDescricao}>
            {textosConsultas.lembrete(dados.regras.lembreteAntecedenciaHoras)}
          </Text>
        ) : null}
        {acoesDaConsulta(consulta)}
      </View>
    );
  }

  const proxima = dados?.proximas[0] ?? null;
  const demaisProximas = dados?.proximas.slice(1) ?? [];

  return (
    <Tela>
      <Marca />
      <Text style={estilos.titulo}>{textosConsultas.titulo}</Text>
      <Text style={estilos.descricao}>
        {textosConsultas.subtitulo(
          nomeComPrefixo(
            perfil.nutricionista.nome,
            perfil.nutricionista.prefixoNome,
          ),
        )}
      </Text>

      {pausado ? (
        <CartaoAviso
          titulo={textosConsultas.pausadoTitulo}
          descricao={textosConsultas.pausadoDescricao}
        />
      ) : null}
      {sucesso ? (
        <View accessibilityRole="alert" style={estilos.sucesso}>
          <Text style={estilos.sucessoTexto}>{sucesso}</Text>
        </View>
      ) : null}
      {erro ? <AvisoErro mensagem={erro} /> : null}

      {carregando ? (
        <Text style={estilos.descricao}>{textosConsultas.carregando}</Text>
      ) : !dados ? (
        <BotaoPrimario
          titulo={textosConsultas.tentarDeNovo}
          aoPressionar={() => {
            setCarregando(true);
            void carregar();
          }}
        />
      ) : (
        <>
          {proxima ? (
            <>
              <Text style={estilos.secaoTitulo}>
                {textosConsultas.proximaTitulo}
              </Text>
              {cartaoConsulta(proxima, true)}
            </>
          ) : (
            <View style={estilos.cartao}>
              <Text style={estilos.cartaoTitulo}>
                {textosConsultas.vazioTitulo}
              </Text>
              <Text style={estilos.cartaoDescricao}>
                {textosConsultas.vazioDescricao}
              </Text>
            </View>
          )}

          {podeMarcar && !formulario ? (
            <BotaoPrimario
              titulo={textosConsultas.marcarNova}
              aoPressionar={() => abrirFormulario({ modo: "marcar" })}
            />
          ) : null}

          {formulario && podeMarcar ? (
            <View style={estilos.formulario}>
              <Text style={estilos.secaoTitulo}>
                {formulario.modo === "marcar"
                  ? textosConsultas.form.tituloMarcar
                  : textosConsultas.form.tituloRemarcar}
              </Text>
              <Text style={estilos.cartaoDescricao}>
                {formulario.modo === "marcar"
                  ? textosConsultas.form.descricaoMarcar
                  : textosConsultas.form.descricaoRemarcar(
                      quando(formulario.consulta),
                    )}
              </Text>
              <Text style={estilos.cartaoDescricao}>
                {textosConsultas.form.antecedencia(
                  dados.regras.antecedenciaMinimaHoras,
                )}{" "}
                {textosConsultas.form.prazo(
                  dados.regras.avisoCancelamentoHoras,
                )}
              </Text>

              {dias.length === 0 ? (
                <Text style={estilos.cartaoDescricao}>
                  {textosConsultas.form.semDias}
                </Text>
              ) : (
                <>
                  <Text style={estilos.rotulo}>
                    {textosConsultas.form.dia}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={estilos.chipsLinha}
                  >
                    {dias.map((dia) => (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{
                          selected: diaSelecionado === dia.data,
                        }}
                        key={dia.data}
                        onPress={() => escolherDia(dia.data)}
                        style={({ pressed }) => [
                          estilos.diaChip,
                          diaSelecionado === dia.data && estilos.chipAtivo,
                          pressed && estilos.pressionado,
                        ]}
                      >
                        <Text
                          style={[
                            estilos.diaSemana,
                            diaSelecionado === dia.data &&
                              estilos.chipTextoAtivo,
                          ]}
                        >
                          {dia.hoje ? textosConsultas.form.hoje : dia.diaSemana}
                        </Text>
                        <Text
                          style={[
                            estilos.diaMes,
                            diaSelecionado === dia.data &&
                              estilos.chipTextoAtivo,
                          ]}
                        >
                          {dia.diaMes} {dia.mes}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <Text style={estilos.rotulo}>
                    {textosConsultas.form.horario}
                  </Text>
                  {carregandoHorarios ? (
                    <Text style={estilos.cartaoDescricao}>
                      {textosConsultas.form.carregandoHorarios}
                    </Text>
                  ) : horarios.length === 0 ? (
                    <Text style={estilos.cartaoDescricao}>
                      {textosConsultas.form.semHorarios}
                    </Text>
                  ) : (
                    <View style={estilos.chipsGrade}>
                      {horarios.map((horario) => (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: horarioSelecionado === horario,
                          }}
                          key={horario}
                          onPress={() => setHorarioSelecionado(horario)}
                          style={({ pressed }) => [
                            estilos.chip,
                            horarioSelecionado === horario &&
                              estilos.chipAtivo,
                            pressed && estilos.pressionado,
                          ]}
                        >
                          <Text
                            style={[
                              estilos.chipTexto,
                              horarioSelecionado === horario &&
                                estilos.chipTextoAtivo,
                            ]}
                          >
                            {horario}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {formulario.modo === "marcar" ? (
                    <>
                      <Text style={estilos.rotulo}>
                        {textosConsultas.form.tipo}
                      </Text>
                      <View style={estilos.chipsGrade}>
                        {dados.regras.tiposDisponiveis.map((item) => (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ selected: tipo === item }}
                            key={item}
                            onPress={() => setTipo(item)}
                            style={({ pressed }) => [
                              estilos.chip,
                              tipo === item && estilos.chipAtivo,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text
                              style={[
                                estilos.chipTexto,
                                tipo === item && estilos.chipTextoAtivo,
                              ]}
                            >
                              {TIPOS_CONSULTA_LABELS[item]}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <Text style={estilos.rotulo}>
                        {textosConsultas.form.local}
                      </Text>
                      <View style={estilos.chipsGrade}>
                        {dados.regras.locaisDisponiveis.map((item) => (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ selected: local === item }}
                            key={item}
                            onPress={() => setLocal(item)}
                            style={({ pressed }) => [
                              estilos.chip,
                              local === item && estilos.chipAtivo,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text
                              style={[
                                estilos.chipTexto,
                                local === item && estilos.chipTextoAtivo,
                              ]}
                            >
                              {LOCAIS_LABELS[item]}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <CampoTexto
                        rotulo={textosConsultas.form.observacao}
                        value={observacao}
                        onChangeText={setObservacao}
                        placeholder={textosConsultas.form.observacaoExemplo}
                        multiline
                        maxLength={500}
                      />
                    </>
                  ) : null}

                  {!horarioSelecionado ? (
                    <Text style={estilos.cartaoDescricao}>
                      {textosConsultas.form.escolhaHorario}
                    </Text>
                  ) : null}
                  <BotaoPrimario
                    titulo={
                      salvando
                        ? textosConsultas.form.salvando
                        : formulario.modo === "marcar"
                          ? textosConsultas.form.confirmarMarcar
                          : textosConsultas.form.confirmarRemarcar
                    }
                    desabilitado={salvando || !horarioSelecionado}
                    aoPressionar={() => void confirmarFormulario()}
                  />
                </>
              )}
              <BotaoSecundario
                titulo={textosConsultas.form.fechar}
                desabilitado={salvando}
                aoPressionar={() => setFormulario(null)}
              />
            </View>
          ) : null}

          {demaisProximas.length > 0 ? (
            <>
              <Text style={estilos.secaoTitulo}>
                {textosConsultas.proximasTitulo}
              </Text>
              {demaisProximas.map((consulta) => cartaoConsulta(consulta))}
            </>
          ) : null}

          <Text style={estilos.secaoTitulo}>
            {textosConsultas.historicoTitulo}
          </Text>
          {dados.historico.length === 0 ? (
            <Text style={estilos.cartaoDescricao}>
              {textosConsultas.historicoVazio}
            </Text>
          ) : (
            dados.historico.map((consulta) => (
              <View key={consulta.id} style={estilos.cartao}>
                <Text style={estilos.cartaoTitulo}>{quando(consulta)}</Text>
                <Text style={estilos.cartaoDescricao}>
                  {TIPOS_CONSULTA_LABELS[consulta.tipoConsulta]} ·{" "}
                  {LOCAIS_LABELS[consulta.local]} ·{" "}
                  {STATUS_AGENDAMENTO_LABELS[consulta.status]}
                </Text>
              </View>
            ))
          )}
        </>
      )}

      <BotaoSecundario titulo={textosConsultas.voltar} aoPressionar={aoVoltar} />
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
  secaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginTop: tema.espacamentos.grande,
    marginBottom: tema.espacamentos.medio,
  },
  sucesso: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.primaria,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  sucessoTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
    fontWeight: "600",
  },
  cartao: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
    gap: 4,
  },
  cartaoDestaque: {
    borderColor: tema.cores.primaria,
    borderWidth: 2,
  },
  destaqueQuando: {
    color: tema.cores.primariaEscura,
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 28,
  },
  cartaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "600",
  },
  cartaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  status: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    lineHeight: 18,
  },
  confirmarTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
    marginTop: tema.espacamentos.pequeno,
  },
  acoesLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tema.espacamentos.pequeno,
    marginTop: tema.espacamentos.pequeno,
  },
  acaoBotao: {
    minHeight: 44,
    justifyContent: "center",
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    paddingHorizontal: tema.espacamentos.medio,
    backgroundColor: tema.cores.superficie,
  },
  acaoTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  acaoTextoCancelar: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  formulario: {
    marginTop: tema.espacamentos.medio,
    gap: tema.espacamentos.pequeno,
  },
  rotulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginTop: tema.espacamentos.medio,
    marginBottom: 6,
  },
  chipsLinha: {
    gap: tema.espacamentos.pequeno,
    paddingRight: tema.espacamentos.medio,
  },
  chipsGrade: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tema.espacamentos.pequeno,
  },
  diaChip: {
    minWidth: 64,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  diaSemana: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  diaMes: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    paddingHorizontal: tema.espacamentos.medio,
  },
  chipAtivo: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  chipTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  chipTextoAtivo: {
    color: tema.cores.sobrePrimaria,
  },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});
