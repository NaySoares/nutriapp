import {
  CATEGORIA_DIARIO_LABELS,
  ORIGEM_ITEM_DIARIO_LABELS,
  type DiarioCalendarioResponse,
  type DiarioDiaResponse,
  type PacienteAppPerfilResponse,
  type RegistroDiario,
  type RegistroDiarioInput,
} from "@salgaapp/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  apiDiarioAtualizar,
  apiDiarioCalendario,
  apiDiarioCriar,
  apiDiarioDia,
  apiDiarioEnviarFoto,
  apiDiarioExcluir,
  apiDiarioRemoverFoto,
  ehSessaoExpirada,
  fonteFotoDiario,
  mensagemAmigavel,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CartaoAviso,
  Marca,
  Tela,
} from "../componentes/base";
import {
  formatarDataExtenso,
  formatarMesExtenso,
  formatarNumero,
  formatarPorcao,
  gradeCalendario,
  hojeISO,
  mesDaDataISO,
  somarDiasISO,
  somarMesesISO,
} from "../diario";
import { tema } from "../tema";
import { textosAcesso, textosDiario } from "../textos";
import { FormularioDiario, type FotoFormularioDiario } from "./diario-formulario";

/**
 * Diário alimentar do paciente (pacote 5): o dia em destaque (total e
 * refeições), navegação por dia, histórico no calendário do mês e
 * registro/edição/exclusão. Uma ação principal por tela — registrar
 * refeição — e o resto escaneável (revenue-centric-design: hierarquia
 * e estado vazio que guia; apple-design: resposta imediata ao toque,
 * alvos grandes, sem controle morto).
 *
 * Atendimento pausado NÃO bloqueia o diário: o aviso acolhedor aparece
 * e registrar continua liberado, como decidido no pacote 3.
 */
export function TelaDiario({
  perfil,
  aoVoltar,
}: {
  perfil: PacienteAppPerfilResponse;
  aoVoltar: () => void;
}) {
  const { accessToken, tokenValido } = useAutenticacao();
  const hoje = hojeISO();
  const [data, setData] = useState(hoje);
  const [dia, setDia] = useState<DiarioDiaResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const [formulario, setFormulario] = useState<{
    registro: RegistroDiario | null;
  } | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  // Registro já salvo cuja foto falhou: salvar de novo atualiza o
  // mesmo registro e tenta só a foto, sem duplicar a refeição.
  const registroSalvoId = useRef<string | null>(null);
  const pausado = perfil.atendimento.estado === "pausado";

  const carregar = useCallback(
    async (dataAlvo: string) => {
      setCarregando(true);
      setErro(null);
      try {
        const token = await tokenValido();
        if (!token) throw new Error(textosDiario.sessaoExpirou);
        setDia(await apiDiarioDia(token, dataAlvo));
      } catch (falha) {
        setErro(
          ehSessaoExpirada(falha)
            ? textosDiario.sessaoExpirou
            : mensagemAmigavel(falha, textosDiario.erroCarregar),
        );
      } finally {
        setCarregando(false);
      }
    },
    [tokenValido],
  );

  // Busca do dia: o carregamento é ligado por quem muda o dia (ou
  // tenta de novo); o efeito só fala com a API e grava o resultado.
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let ativo = true;
    tokenValido()
      .then((token) => {
        if (!token) throw new Error(textosDiario.sessaoExpirou);
        return apiDiarioDia(token, data);
      })
      .then((resultado) => {
        if (ativo) setDia(resultado);
      })
      .catch((falha: unknown) => {
        if (!ativo) return;
        setErro(
          ehSessaoExpirada(falha)
            ? textosDiario.sessaoExpirou
            : mensagemAmigavel(falha, textosDiario.erroCarregar),
        );
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [data, tentativa, tokenValido]);

  function mudarDia(novaData: string) {
    setCarregando(true);
    setErro(null);
    setData(novaData);
  }

  function tentarDeNovo() {
    setCarregando(true);
    setErro(null);
    setTentativa((atual) => atual + 1);
  }

  async function salvar(
    input: RegistroDiarioInput,
    foto: FotoFormularioDiario,
  ) {
    const token = await tokenValido();
    if (!token) throw new Error(textosDiario.sessaoExpirou);
    const registroId =
      formulario?.registro?.id ?? registroSalvoId.current ?? null;
    let salvoId: string;
    if (registroId) {
      salvoId = (await apiDiarioAtualizar(token, registroId, input)).registro
        .id;
    } else {
      salvoId = (await apiDiarioCriar(token, input)).registro.id;
      registroSalvoId.current = salvoId;
    }
    try {
      if (foto.arquivo) {
        await apiDiarioEnviarFoto(token, salvoId, foto.arquivo);
      } else if (foto.remover) {
        await apiDiarioRemoverFoto(token, salvoId);
      }
    } catch (falha) {
      // O registro está salvo; só a foto não foi. O formulário fica
      // aberto e salvar de novo tenta a foto no mesmo registro.
      if (ehSessaoExpirada(falha)) throw falha;
      throw new Error(
        `${textosDiario.form.fotoErroSalvar} ${mensagemAmigavel(falha, "")}`.trim(),
      );
    }
    registroSalvoId.current = null;
    setFormulario(null);
    await carregar(data);
  }

  function fecharFormulario() {
    const tinhaSalvo = registroSalvoId.current !== null;
    registroSalvoId.current = null;
    setFormulario(null);
    // Fechou depois de salvar sem a foto: a lista mostra o registro.
    if (tinhaSalvo) void carregar(data);
  }

  function confirmarExclusao(registro: RegistroDiario) {
    Alert.alert(textosDiario.excluirTitulo, textosDiario.excluirDescricao, [
      { text: textosDiario.cancelar, style: "cancel" },
      {
        text: textosDiario.excluirConfirmar,
        style: "destructive",
        onPress: () => void excluir(registro),
      },
    ]);
  }

  async function excluir(registro: RegistroDiario) {
    setExcluindo(registro.id);
    setErro(null);
    try {
      const token = await tokenValido();
      if (!token) throw new Error(textosDiario.sessaoExpirou);
      await apiDiarioExcluir(token, registro.id);
      await carregar(data);
    } catch (falha) {
      setErro(
        ehSessaoExpirada(falha)
          ? textosDiario.sessaoExpirou
          : mensagemAmigavel(falha, textosDiario.erroCarregar),
      );
    } finally {
      setExcluindo(null);
    }
  }

  return (
    <Tela>
      <Marca />
      <Text style={estilos.titulo}>{textosDiario.titulo}</Text>
      <Text style={estilos.descricao}>{textosDiario.subtitulo}</Text>

      {pausado ? (
        <CartaoAviso
          descricao={textosAcesso.pausado.descricao}
          titulo={textosAcesso.pausado.titulo}
        />
      ) : null}

      <View style={estilos.navegacaoDia}>
        <Pressable
          accessibilityLabel={textosDiario.diaAnterior}
          accessibilityRole="button"
          onPress={() => mudarDia(somarDiasISO(data, -1))}
          style={({ pressed }) => [
            estilos.setaDia,
            pressed && estilos.pressionado,
          ]}
        >
          <Text style={estilos.setaTexto}>‹</Text>
        </Pressable>
        <View style={estilos.dataCentro}>
          <Text style={estilos.dataTitulo}>
            {data === hoje ? textosDiario.hoje : formatarDataExtenso(data)}
          </Text>
          {data === hoje ? (
            <Text style={estilos.dataDetalhe}>{formatarDataExtenso(data)}</Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => mudarDia(hoje)}
              style={({ pressed }) => pressed && estilos.pressionado}
            >
              <Text style={estilos.linkHoje}>{textosDiario.hoje}</Text>
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityLabel={textosDiario.diaSeguinte}
          accessibilityRole="button"
          accessibilityState={{ disabled: data >= hoje }}
          disabled={data >= hoje}
          onPress={() => mudarDia(somarDiasISO(data, 1))}
          style={({ pressed }) => [
            estilos.setaDia,
            data >= hoje && estilos.setaDesabilitada,
            pressed && data < hoje && estilos.pressionado,
          ]}
        >
          <Text style={estilos.setaTexto}>›</Text>
        </Pressable>
      </View>

      <BotaoSecundario
        aoPressionar={() => setCalendarioAberto(true)}
        titulo={textosDiario.abrirCalendario}
      />

      {carregando ? (
        <View style={estilos.centro}>
          <ActivityIndicator color={tema.cores.primaria} size="large" />
          <Text style={estilos.ajuda}>{textosDiario.carregando}</Text>
        </View>
      ) : erro && !dia ? (
        <>
          <AvisoErro mensagem={erro} />
          <BotaoSecundario
            aoPressionar={tentarDeNovo}
            titulo={textosDiario.tentarDeNovo}
          />
        </>
      ) : dia ? (
        <>
          {erro ? <AvisoErro mensagem={erro} /> : null}
          <View style={estilos.resumo}>
            <Text style={estilos.resumoRotulo}>{textosDiario.totalDia}</Text>
            <Text style={estilos.resumoKcal}>
              {formatarNumero(dia.totais.energiaKcal, 0)} kcal
            </Text>
            <Text style={estilos.resumoMacros}>
              Proteína {formatarNumero(dia.totais.proteinaG)} g · Carboidrato{" "}
              {formatarNumero(dia.totais.carboidratoG)} g · Gordura{" "}
              {formatarNumero(dia.totais.lipidiosG)} g · Fibra{" "}
              {formatarNumero(dia.totais.fibraG)} g
            </Text>
            {dia.totais.itensSemNutrientes > 0 ? (
              <Text style={estilos.resumoNota}>
                {textosDiario.itensSemNutrientes(
                  dia.totais.itensSemNutrientes,
                )}
              </Text>
            ) : null}
          </View>

          {dia.registros.length === 0 ? (
            <View style={estilos.vazio}>
              <Text style={estilos.vazioTitulo}>{textosDiario.vazioTitulo}</Text>
              <Text style={estilos.vazioDescricao}>
                {textosDiario.vazioDescricao}
              </Text>
            </View>
          ) : (
            dia.registros.map((registro) => (
              <View key={registro.id} style={estilos.cartao}>
                <View style={estilos.cartaoCabecalho}>
                  <Text style={estilos.cartaoTitulo}>
                    {CATEGORIA_DIARIO_LABELS[registro.categoria]}
                    {registro.horario ? ` · ${registro.horario}` : ""}
                  </Text>
                  <Text style={estilos.cartaoKcal}>
                    {formatarNumero(
                      registro.itens.reduce(
                        (soma, item) => soma + (item.energiaKcal ?? 0),
                        0,
                      ),
                      0,
                    )}{" "}
                    kcal
                  </Text>
                </View>
                {registro.fotoUrl && accessToken() ? (
                  <Image
                    accessibilityLabel={textosDiario.form.fotoAlt}
                    resizeMode="cover"
                    source={fonteFotoDiario(
                      registro.fotoUrl,
                      accessToken()!,
                    )}
                    style={estilos.foto}
                  />
                ) : null}
                {registro.itens.map((item) => (
                  <View key={item.id} style={estilos.linhaItem}>
                    <Text style={estilos.itemNome}>{item.alimentoNome}</Text>
                    <Text style={estilos.itemDetalhe}>
                      {[
                        formatarPorcao(item),
                        item.energiaKcal !== null
                          ? `${formatarNumero(item.energiaKcal, 0)} kcal`
                          : null,
                        ORIGEM_ITEM_DIARIO_LABELS[item.origem],
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                ))}
                {registro.observacao ? (
                  <Text style={estilos.nota}>
                    {textosDiario.observacao}: {registro.observacao}
                  </Text>
                ) : null}
                {registro.sintomas ? (
                  <Text style={estilos.nota}>
                    {textosDiario.sintomas}: {registro.sintomas}
                  </Text>
                ) : null}
                <View style={estilos.acoes}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setFormulario({ registro })}
                    style={({ pressed }) => [
                      estilos.acao,
                      pressed && estilos.pressionado,
                    ]}
                  >
                    <Text style={estilos.acaoTexto}>{textosDiario.editar}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: excluindo === registro.id,
                    }}
                    disabled={excluindo === registro.id}
                    onPress={() => confirmarExclusao(registro)}
                    style={({ pressed }) => [
                      estilos.acao,
                      pressed && estilos.pressionado,
                    ]}
                  >
                    <Text style={estilos.acaoExcluirTexto}>
                      {excluindo === registro.id
                        ? textosDiario.excluindo
                        : textosDiario.excluir}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </>
      ) : null}

      <BotaoPrimario
        aoPressionar={() => setFormulario({ registro: null })}
        titulo={textosDiario.registrar}
      />
      <BotaoSecundario aoPressionar={aoVoltar} titulo={textosDiario.voltar} />

      {calendarioAberto ? (
        <CalendarioDiario
          aoEscolher={(escolhida) => {
            mudarDia(escolhida);
            setCalendarioAberto(false);
          }}
          aoFechar={() => setCalendarioAberto(false)}
          dataSelecionada={data}
          hoje={hoje}
        />
      ) : null}
      {formulario ? (
        <FormularioDiario
          aoFechar={fecharFormulario}
          aoSalvar={salvar}
          data={data}
          registroInicial={formulario.registro}
        />
      ) : null}
    </Tela>
  );
}

function CalendarioDiario({
  dataSelecionada,
  hoje,
  aoEscolher,
  aoFechar,
}: {
  dataSelecionada: string;
  hoje: string;
  aoEscolher: (data: string) => void;
  aoFechar: () => void;
}) {
  const { tokenValido } = useAutenticacao();
  const [mes, setMes] = useState(mesDaDataISO(dataSelecionada));
  const [calendario, setCalendario] =
    useState<DiarioCalendarioResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let ativo = true;
    tokenValido()
      .then((token) => {
        if (!token) throw new Error(textosDiario.sessaoExpirou);
        return apiDiarioCalendario(token, mes);
      })
      .then((resultado) => {
        if (ativo) setCalendario(resultado);
      })
      .catch((falha: unknown) => {
        if (!ativo) return;
        setErro(
          ehSessaoExpirada(falha)
            ? textosDiario.sessaoExpirou
            : mensagemAmigavel(falha, textosDiario.erroCarregar),
        );
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [mes, tentativa, tokenValido]);

  function mudarMes(novoMes: string) {
    setCarregando(true);
    setErro(null);
    setMes(novoMes);
  }

  const celulas = gradeCalendario(mes, calendario?.dias ?? [], hoje);
  const mesFuturo = somarMesesISO(mes, 1) > mesDaDataISO(hoje);

  return (
    <Modal
      animationType="slide"
      onRequestClose={aoFechar}
      presentationStyle="pageSheet"
      visible
    >
      <SafeAreaView style={estilos.modal}>
        <View style={estilos.modalConteudo}>
          <View style={estilos.navegacaoDia}>
            <Pressable
              accessibilityLabel={textosDiario.mesAnterior}
              accessibilityRole="button"
              onPress={() => mudarMes(somarMesesISO(mes, -1))}
              style={({ pressed }) => [
                estilos.setaDia,
                pressed && estilos.pressionado,
              ]}
            >
              <Text style={estilos.setaTexto}>‹</Text>
            </Pressable>
            <Text style={estilos.mesTitulo}>{formatarMesExtenso(mes)}</Text>
            <Pressable
              accessibilityLabel={textosDiario.mesSeguinte}
              accessibilityRole="button"
              accessibilityState={{ disabled: mesFuturo }}
              disabled={mesFuturo}
              onPress={() => mudarMes(somarMesesISO(mes, 1))}
              style={({ pressed }) => [
                estilos.setaDia,
                mesFuturo && estilos.setaDesabilitada,
                pressed && !mesFuturo && estilos.pressionado,
              ]}
            >
              <Text style={estilos.setaTexto}>›</Text>
            </Pressable>
          </View>

          <View style={estilos.gradeSemana}>
            {["D", "S", "T", "Q", "Q", "S", "S"].map((letra, indice) => (
              <Text key={indice} style={estilos.diaSemana}>
                {letra}
              </Text>
            ))}
          </View>

          {carregando ? (
            <ActivityIndicator
              color={tema.cores.primaria}
              size="large"
              style={estilos.carregandoCalendario}
            />
          ) : erro ? (
            <>
              <AvisoErro mensagem={erro} />
              <BotaoSecundario
                aoPressionar={() => {
                  setCarregando(true);
                  setErro(null);
                  setTentativa((atual) => atual + 1);
                }}
                titulo={textosDiario.tentarDeNovo}
              />
            </>
          ) : (
            <View style={estilos.grade}>
              {celulas.map((celula, indice) =>
                celula.data === null ? (
                  <View key={`vazia-${indice}`} style={estilos.celula} />
                ) : (
                  <Pressable
                    accessibilityLabel={
                      celula.temRegistro
                        ? `${formatarDataExtenso(celula.data)}, com registro`
                        : formatarDataExtenso(celula.data)
                    }
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: celula.futuro,
                      selected: celula.data === dataSelecionada,
                    }}
                    disabled={celula.futuro}
                    key={celula.data}
                    onPress={() => aoEscolher(celula.data!)}
                    style={({ pressed }) => [
                      estilos.celula,
                      celula.data === dataSelecionada &&
                        estilos.celulaSelecionada,
                      celula.futuro && estilos.celulaFutura,
                      pressed && !celula.futuro && estilos.pressionado,
                    ]}
                  >
                    <Text
                      style={[
                        estilos.celulaDia,
                        celula.data === dataSelecionada &&
                          estilos.celulaDiaSelecionado,
                      ]}
                    >
                      {celula.dia}
                    </Text>
                    {celula.temRegistro ? (
                      <View
                        style={[
                          estilos.pontoRegistro,
                          celula.data === dataSelecionada &&
                            estilos.pontoSelecionado,
                        ]}
                      />
                    ) : (
                      <View style={estilos.pontoVazio} />
                    )}
                  </Pressable>
                ),
              )}
            </View>
          )}

          <BotaoSecundario
            aoPressionar={aoFechar}
            titulo={textosDiario.fecharCalendario}
          />
        </View>
      </SafeAreaView>
    </Modal>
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
  ajuda: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    marginTop: tema.espacamentos.pequeno,
  },
  centro: {
    alignItems: "center",
    paddingVertical: tema.espacamentos.grande,
  },
  navegacaoDia: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: tema.espacamentos.pequeno,
  },
  setaDia: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
  },
  setaDesabilitada: { opacity: 0.35 },
  setaTexto: {
    color: tema.cores.primariaEscura,
    fontSize: 26,
    fontWeight: "700",
    lineHeight: 28,
  },
  dataCentro: { flex: 1, alignItems: "center" },
  dataTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  dataDetalhe: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    textTransform: "capitalize",
  },
  linkHoje: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    paddingVertical: 4,
  },
  resumo: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginTop: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  resumoRotulo: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  resumoKcal: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.titulo,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginVertical: 2,
  },
  resumoMacros: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
  },
  resumoNota: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    marginTop: 4,
  },
  vazio: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.grande,
    alignItems: "center",
    marginBottom: tema.espacamentos.medio,
  },
  vazioTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  vazioDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
    textAlign: "center",
  },
  cartao: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  cartaoCabecalho: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: tema.espacamentos.pequeno,
  },
  cartaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
  },
  cartaoKcal: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  foto: {
    width: "100%",
    height: 200,
    borderRadius: tema.raios.cartao,
    marginBottom: tema.espacamentos.pequeno,
    backgroundColor: tema.cores.superficie,
  },
  linhaItem: { paddingVertical: 4 },
  itemNome: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  itemDetalhe: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
  },
  nota: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
    marginTop: tema.espacamentos.pequeno,
  },
  acoes: {
    flexDirection: "row",
    gap: tema.espacamentos.medio,
    marginTop: tema.espacamentos.pequeno,
  },
  acao: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  acaoTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  acaoExcluirTexto: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  modal: { flex: 1, backgroundColor: tema.cores.fundo },
  modalConteudo: {
    paddingHorizontal: tema.espacamentos.grande,
    paddingTop: tema.espacamentos.grande,
    paddingBottom: tema.espacamentos.extraGrande,
  },
  mesTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  gradeSemana: { flexDirection: "row", marginBottom: 4 },
  diaSemana: {
    flex: 1,
    textAlign: "center",
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  grade: { flexDirection: "row", flexWrap: "wrap" },
  celula: {
    width: "14.28%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tema.raios.botao,
  },
  celulaSelecionada: { backgroundColor: tema.cores.primaria },
  celulaFutura: { opacity: 0.35 },
  celulaDia: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  celulaDiaSelecionado: { color: tema.cores.sobrePrimaria },
  pontoRegistro: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: tema.cores.primaria,
    marginTop: 3,
  },
  pontoSelecionado: { backgroundColor: tema.cores.sobrePrimaria },
  pontoVazio: { width: 6, height: 6, marginTop: 3 },
  carregandoCalendario: { marginVertical: tema.espacamentos.grande },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});
