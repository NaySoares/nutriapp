import {
  NIVEL_BEM_ESTAR_LABELS,
  TIPO_DOCUMENTO_PACIENTE_LABELS,
  TIPOS_DOCUMENTO_PACIENTE,
  type RegistroSaude,
  type SaudePacienteResponse,
  type TipoDocumentoPaciente,
} from "@salgaapp/shared";
import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  apiEnviarDocumento,
  apiExcluirDocumento,
  apiExcluirRegistroSaude,
  apiRegistrarSaude,
  apiSaude,
  ErroApi,
  type ArquivoDocumentoEscolhido,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
  Tela,
} from "../componentes/base";
import {
  barrasEvolucaoPeso,
  formatarDataSaude,
  formatarNumeroSaude,
  formatarTamanhoArquivo,
  formatarVariacaoKg,
  formularioDaAnotacao,
  formularioSaudeVazio,
  hojeLocal,
  montarRegistroSaude,
  validarArquivoDocumento,
  type FormularioSaude,
} from "../saude";
import { tema } from "../tema";
import { textosSaude } from "../textos";

/**
 * Saúde e evolução no aplicativo (pacote 7 — ver docs/decisoes.md).
 * Hierarquia de um relance (revenue-centric-design, dashboards):
 * resumo da evolução primeiro, gráfico com as duas origens, a ação
 * de anotar hoje, o histórico e os exames/documentos. Resposta
 * imediata ao toque e nenhum controle morto (apple-design): validar
 * antes de enviar, excluir pede confirmação no próprio cartão,
 * erro tem tentar de novo.
 *
 * Sem julgamento: variação de peso é informação do caminho, sono e
 * disposição são níveis acolhedores, nada vira nota ou diagnóstico.
 * Atendimento pausado não bloqueia esta tela.
 */

function resumoRegistro(registro: RegistroSaude): string {
  const partes: string[] = [];
  if (registro.pesoKg !== null) {
    partes.push(`${formatarNumeroSaude(registro.pesoKg)} kg`);
  }
  if (registro.cinturaCm !== null) {
    partes.push(`cintura ${formatarNumeroSaude(registro.cinturaCm)} cm`);
  }
  if (registro.quadrilCm !== null) {
    partes.push(`quadril ${formatarNumeroSaude(registro.quadrilCm)} cm`);
  }
  if (registro.bracoCm !== null) {
    partes.push(`braço ${formatarNumeroSaude(registro.bracoCm)} cm`);
  }
  if (registro.coxaCm !== null) {
    partes.push(`coxa ${formatarNumeroSaude(registro.coxaCm)} cm`);
  }
  if (registro.sonoHoras !== null) {
    partes.push(`sono ${formatarNumeroSaude(registro.sonoHoras)} h`);
  }
  if (registro.qualidadeSono !== null) {
    partes.push(
      `sono ${NIVEL_BEM_ESTAR_LABELS[registro.qualidadeSono]?.toLowerCase()}`,
    );
  }
  if (registro.disposicao !== null) {
    partes.push(
      `disposição ${NIVEL_BEM_ESTAR_LABELS[registro.disposicao]?.toLowerCase()}`,
    );
  }
  if (registro.sintomas) partes.push(registro.sintomas);
  return partes.join(" · ");
}

function SeletorNivel({
  rotulo,
  valor,
  aoEscolher,
}: {
  rotulo: string;
  valor: number | null;
  aoEscolher: (nivel: number | null) => void;
}) {
  return (
    <View style={estilos.campoBloco}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <View style={estilos.niveis}>
        {[1, 2, 3, 4, 5].map((nivel) => {
          const selecionado = valor === nivel;
          return (
            <Pressable
              accessibilityLabel={`${rotulo} ${NIVEL_BEM_ESTAR_LABELS[nivel]}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selecionado }}
              key={nivel}
              onPress={() => aoEscolher(selecionado ? null : nivel)}
              style={({ pressed }) => [
                estilos.nivel,
                selecionado && estilos.nivelSelecionado,
                pressed && estilos.pressionado,
              ]}
            >
              <Text
                style={[
                  estilos.nivelTexto,
                  selecionado && estilos.nivelTextoSelecionado,
                ]}
              >
                {nivel}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {valor !== null ? (
        <Text style={estilos.nivelDescricao}>
          {NIVEL_BEM_ESTAR_LABELS[valor]} — toque de novo para limpar.
        </Text>
      ) : null}
    </View>
  );
}

export function TelaSaude({ aoVoltar }: { aoVoltar: () => void }) {
  const { accessToken } = useAutenticacao();
  const [dados, setDados] = useState<SaudePacienteResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [formulario, setFormulario] =
    useState<FormularioSaude>(formularioSaudeVazio);
  const [salvando, setSalvando] = useState(false);
  const [confirmandoRegistroId, setConfirmandoRegistroId] = useState<
    string | null
  >(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [tituloDocumento, setTituloDocumento] = useState("");
  const [tipoDocumento, setTipoDocumento] =
    useState<TipoDocumentoPaciente>("exame");
  const [arquivo, setArquivo] =
    useState<ArquivoDocumentoEscolhido | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmandoDocumentoId, setConfirmandoDocumentoId] = useState<
    string | null
  >(null);

  const hoje = hojeLocal();

  const aplicarDados = useCallback(
    (resposta: SaudePacienteResponse) => {
      setDados(resposta);
      setFormulario(
        formularioDaAnotacao(
          resposta.registros.find((registro) => registro.data === hoje),
        ),
      );
    },
    [hoje],
  );

  const carregar = useCallback(async () => {
    const token = accessToken();
    if (!token) {
      setCarregando(false);
      setErro(textosSaude.sessaoExpirou);
      return;
    }
    setCarregando(true);
    setErro(null);
    try {
      aplicarDados(await apiSaude(token));
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosSaude.erroCarregar,
      );
    } finally {
      setCarregando(false);
    }
  }, [accessToken, aplicarDados]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const token = accessToken();
      if (!token) {
        if (ativo) {
          setCarregando(false);
          setErro(textosSaude.sessaoExpirou);
        }
        return;
      }
      try {
        const resposta = await apiSaude(token);
        if (ativo) aplicarDados(resposta);
      } catch (reason) {
        if (ativo) {
          setErro(
            reason instanceof ErroApi
              ? reason.message
              : textosSaude.erroCarregar,
          );
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [accessToken, aplicarDados]);

  const barras = useMemo(
    () => barrasEvolucaoPeso(dados?.evolucaoPeso ?? []),
    [dados],
  );

  async function salvarAnotacao() {
    const montado = montarRegistroSaude(formulario, hoje);
    if ("erro" in montado) {
      setErro(montado.erro);
      return;
    }
    const token = accessToken();
    if (!token) {
      setErro(textosSaude.sessaoExpirou);
      return;
    }
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      await apiRegistrarSaude(token, montado.input);
      aplicarDados(await apiSaude(token));
      setAviso(textosSaude.anotar.salvo);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosSaude.erroCarregar,
      );
    } finally {
      setSalvando(false);
    }
  }

  async function excluirRegistro(registroId: string) {
    const token = accessToken();
    if (!token) {
      setErro(textosSaude.sessaoExpirou);
      return;
    }
    setExcluindoId(registroId);
    setErro(null);
    try {
      await apiExcluirRegistroSaude(token, registroId);
      setConfirmandoRegistroId(null);
      aplicarDados(await apiSaude(token));
      setAviso(textosSaude.historico.excluido);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosSaude.erroCarregar,
      );
    } finally {
      setExcluindoId(null);
    }
  }

  async function escolherArquivo() {
    setErro(null);
    const resultado = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/jpeg", "image/png"],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (resultado.canceled || !resultado.assets[0]) return;
    const escolhido = resultado.assets[0];
    const problema = validarArquivoDocumento({
      nome: escolhido.name,
      mime: escolhido.mimeType ?? null,
      tamanhoBytes: escolhido.size ?? null,
    });
    if (problema) {
      setErro(problema);
      return;
    }
    setArquivo({
      uri: escolhido.uri,
      nome: escolhido.name,
      mime: escolhido.mimeType ?? "application/octet-stream",
    });
    if (!tituloDocumento.trim()) {
      setTituloDocumento(
        escolhido.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
      );
    }
  }

  async function enviarDocumento() {
    if (!tituloDocumento.trim()) {
      setErro(textosSaude.documentos.tituloVazio);
      return;
    }
    if (!arquivo) {
      setErro(textosSaude.documentos.arquivoVazio);
      return;
    }
    const token = accessToken();
    if (!token) {
      setErro(textosSaude.sessaoExpirou);
      return;
    }
    setEnviando(true);
    setErro(null);
    setAviso(null);
    try {
      await apiEnviarDocumento(token, {
        titulo: tituloDocumento.trim(),
        tipo: tipoDocumento,
        arquivo,
      });
      setTituloDocumento("");
      setArquivo(null);
      aplicarDados(await apiSaude(token));
      setAviso(textosSaude.documentos.enviado);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosSaude.erroCarregar,
      );
    } finally {
      setEnviando(false);
    }
  }

  async function excluirDocumento(documentoId: string) {
    const token = accessToken();
    if (!token) {
      setErro(textosSaude.sessaoExpirou);
      return;
    }
    setExcluindoId(documentoId);
    setErro(null);
    try {
      await apiExcluirDocumento(token, documentoId);
      setConfirmandoDocumentoId(null);
      aplicarDados(await apiSaude(token));
      setAviso(textosSaude.documentos.excluido);
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosSaude.erroCarregar,
      );
    } finally {
      setExcluindoId(null);
    }
  }

  const resumo = dados?.resumo;

  return (
    <Tela>
      <Pressable
        accessibilityRole="button"
        onPress={aoVoltar}
        style={({ pressed }) => [pressed && estilos.pressionado]}
      >
        <Text style={estilos.voltar}>‹ {textosSaude.voltar}</Text>
      </Pressable>
      <Text style={estilos.titulo}>{textosSaude.titulo}</Text>
      <Text style={estilos.descricao}>{textosSaude.subtitulo}</Text>

      {erro ? <AvisoErro mensagem={erro} /> : null}
      {aviso ? (
        <View accessibilityRole="alert" style={estilos.avisoSucesso}>
          <Text style={estilos.avisoSucessoTexto}>{aviso}</Text>
        </View>
      ) : null}

      {carregando ? (
        <Text style={estilos.descricao}>{textosSaude.carregando}</Text>
      ) : !dados ? (
        <BotaoPrimario
          aoPressionar={() => void carregar()}
          titulo={textosSaude.tentarDeNovo}
        />
      ) : (
        <>
          <View style={estilos.cartao}>
            <Text style={estilos.cartaoTitulo}>
              {textosSaude.evolucao.titulo}
            </Text>
            {resumo && resumo.ultimoPesoKg !== null && resumo.ultimaData ? (
              <>
                <Text style={estilos.resumoPeso}>
                  {textosSaude.evolucao.ultimoPeso(
                    formatarNumeroSaude(resumo.ultimoPesoKg),
                    formatarDataSaude(resumo.ultimaData),
                  )}
                </Text>
                <Text style={estilos.cartaoDescricao}>
                  {resumo.variacaoKg !== null && resumo.desdeData
                    ? textosSaude.evolucao.variacao(
                        formatarVariacaoKg(resumo.variacaoKg),
                        formatarDataSaude(resumo.desdeData),
                      )
                    : textosSaude.evolucao.umPonto}
                </Text>
                <View style={estilos.grafico}>
                  {barras.map(({ alturaRelativa, ponto }, indice) => (
                    <View
                      accessibilityLabel={`${formatarDataSaude(ponto.data)}: ${formatarNumeroSaude(ponto.pesoKg)} kg, ${ponto.origem === "paciente" ? textosSaude.evolucao.legendaPaciente : textosSaude.evolucao.legendaConsulta}`}
                      key={`${ponto.data}-${ponto.origem}-${indice}`}
                      style={[
                        estilos.barra,
                        {
                          height: Math.max(alturaRelativa * 96, 8),
                          backgroundColor:
                            ponto.origem === "paciente"
                              ? tema.cores.primaria
                              : tema.cores.primariaEscura,
                          opacity: ponto.origem === "paciente" ? 0.55 : 1,
                        },
                      ]}
                    />
                  ))}
                </View>
                <Text style={estilos.legenda}>
                  {textosSaude.evolucao.legendaPaciente} ·{" "}
                  {textosSaude.evolucao.legendaConsulta}
                </Text>
                {dados.metaPesoKg !== null ? (
                  <Text style={estilos.cartaoDescricao}>
                    {textosSaude.evolucao.meta(
                      formatarNumeroSaude(dados.metaPesoKg),
                    )}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={estilos.cartaoTituloMenor}>
                  {textosSaude.evolucao.vazioTitulo}
                </Text>
                <Text style={estilos.cartaoDescricao}>
                  {textosSaude.evolucao.vazioDescricao}
                </Text>
              </>
            )}
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.cartaoTitulo}>{textosSaude.anotar.titulo}</Text>
            <Text style={estilos.cartaoDescricao}>
              {textosSaude.anotar.descricao}
            </Text>
            <View style={estilos.espaco} />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(peso) =>
                setFormulario((atual) => ({ ...atual, peso }))
              }
              placeholder={textosSaude.anotar.pesoExemplo}
              rotulo={textosSaude.anotar.peso}
              value={formulario.peso}
            />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(cintura) =>
                setFormulario((atual) => ({ ...atual, cintura }))
              }
              placeholder={textosSaude.anotar.cinturaExemplo}
              rotulo={textosSaude.anotar.cintura}
              value={formulario.cintura}
            />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(quadril) =>
                setFormulario((atual) => ({ ...atual, quadril }))
              }
              placeholder={textosSaude.anotar.quadrilExemplo}
              rotulo={textosSaude.anotar.quadril}
              value={formulario.quadril}
            />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(braco) =>
                setFormulario((atual) => ({ ...atual, braco }))
              }
              placeholder={textosSaude.anotar.bracoExemplo}
              rotulo={textosSaude.anotar.braco}
              value={formulario.braco}
            />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(coxa) =>
                setFormulario((atual) => ({ ...atual, coxa }))
              }
              placeholder={textosSaude.anotar.coxaExemplo}
              rotulo={textosSaude.anotar.coxa}
              value={formulario.coxa}
            />
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={(sonoHoras) =>
                setFormulario((atual) => ({ ...atual, sonoHoras }))
              }
              placeholder={textosSaude.anotar.sonoExemplo}
              rotulo={textosSaude.anotar.sonoHoras}
              value={formulario.sonoHoras}
            />
            <SeletorNivel
              aoEscolher={(qualidadeSono) =>
                setFormulario((atual) => ({ ...atual, qualidadeSono }))
              }
              rotulo={textosSaude.anotar.qualidadeSono}
              valor={formulario.qualidadeSono}
            />
            <SeletorNivel
              aoEscolher={(disposicao) =>
                setFormulario((atual) => ({ ...atual, disposicao }))
              }
              rotulo={textosSaude.anotar.disposicao}
              valor={formulario.disposicao}
            />
            <CampoTexto
              multiline
              onChangeText={(sintomas) =>
                setFormulario((atual) => ({ ...atual, sintomas }))
              }
              placeholder={textosSaude.anotar.sintomasExemplo}
              rotulo={textosSaude.anotar.sintomas}
              value={formulario.sintomas}
            />
            <BotaoPrimario
              aoPressionar={() => void salvarAnotacao()}
              desabilitado={salvando}
              titulo={
                salvando
                  ? textosSaude.anotar.salvando
                  : textosSaude.anotar.salvar
              }
            />
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.cartaoTitulo}>
              {textosSaude.historico.titulo}
            </Text>
            {dados.registros.length === 0 ? (
              <Text style={estilos.cartaoDescricao}>
                {textosSaude.historico.vazio}
              </Text>
            ) : (
              dados.registros.map((registro) => (
                <View key={registro.id} style={estilos.linha}>
                  <View style={estilos.linhaTexto}>
                    <Text style={estilos.linhaTitulo}>
                      {formatarDataSaude(registro.data)}
                    </Text>
                    <Text style={estilos.cartaoDescricao}>
                      {resumoRegistro(registro)}
                    </Text>
                    {confirmandoRegistroId === registro.id ? (
                      <>
                        <Text style={estilos.confirmacao}>
                          {textosSaude.historico.excluirTitulo}{" "}
                          {textosSaude.historico.excluirDescricao}
                        </Text>
                        <View style={estilos.acoesLinha}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={excluindoId === registro.id}
                            onPress={() =>
                              void excluirRegistro(registro.id)
                            }
                            style={({ pressed }) => [
                              estilos.botaoPerigo,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text style={estilos.botaoPerigoTexto}>
                              {excluindoId === registro.id
                                ? textosSaude.historico.excluindo
                                : textosSaude.historico.excluirConfirmar}
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setConfirmandoRegistroId(null)}
                            style={({ pressed }) => [
                              estilos.botaoTexto,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text style={estilos.botaoTextoRotulo}>
                              {textosSaude.historico.cancelar}
                            </Text>
                          </Pressable>
                        </View>
                      </>
                    ) : null}
                  </View>
                  {confirmandoRegistroId !== registro.id ? (
                    <Pressable
                      accessibilityLabel={`${textosSaude.historico.excluir} anotação de ${formatarDataSaude(registro.data)}`}
                      accessibilityRole="button"
                      onPress={() => setConfirmandoRegistroId(registro.id)}
                      style={({ pressed }) => [
                        estilos.botaoTexto,
                        pressed && estilos.pressionado,
                      ]}
                    >
                      <Text style={estilos.botaoTextoRotulo}>
                        {textosSaude.historico.excluir}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
          </View>

          <View style={estilos.cartao}>
            <Text style={estilos.cartaoTitulo}>
              {textosSaude.documentos.titulo}
            </Text>
            <Text style={estilos.cartaoDescricao}>
              {textosSaude.documentos.descricao}
            </Text>
            <View style={estilos.espaco} />
            <CampoTexto
              onChangeText={setTituloDocumento}
              placeholder={textosSaude.documentos.tituloExemplo}
              rotulo={textosSaude.documentos.tituloCampo}
              value={tituloDocumento}
            />
            <View style={estilos.campoBloco}>
              <Text style={estilos.rotulo}>{textosSaude.documentos.tipo}</Text>
              <View style={estilos.niveis}>
                {TIPOS_DOCUMENTO_PACIENTE.map((tipo) => {
                  const selecionado = tipoDocumento === tipo;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: selecionado }}
                      key={tipo}
                      onPress={() => setTipoDocumento(tipo)}
                      style={({ pressed }) => [
                        estilos.tipoChip,
                        selecionado && estilos.nivelSelecionado,
                        pressed && estilos.pressionado,
                      ]}
                    >
                      <Text
                        style={[
                          estilos.tipoChipTexto,
                          selecionado && estilos.nivelTextoSelecionado,
                        ]}
                      >
                        {TIPO_DOCUMENTO_PACIENTE_LABELS[tipo]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Text style={estilos.cartaoDescricao}>
              {arquivo ? arquivo.nome : textosSaude.documentos.nenhumArquivo}
            </Text>
            <BotaoSecundario
              aoPressionar={() => void escolherArquivo()}
              desabilitado={enviando}
              titulo={
                arquivo
                  ? textosSaude.documentos.trocar
                  : textosSaude.documentos.escolher
              }
            />
            <BotaoPrimario
              aoPressionar={() => void enviarDocumento()}
              desabilitado={enviando}
              titulo={
                enviando
                  ? textosSaude.documentos.enviando
                  : textosSaude.documentos.enviar
              }
            />
            <View style={estilos.espaco} />
            {dados.documentos.length === 0 ? (
              <Text style={estilos.cartaoDescricao}>
                {textosSaude.documentos.vazio}
              </Text>
            ) : (
              dados.documentos.map((documento) => (
                <View key={documento.id} style={estilos.linha}>
                  <View style={estilos.linhaTexto}>
                    <Text style={estilos.linhaTitulo}>{documento.titulo}</Text>
                    <Text style={estilos.cartaoDescricao}>
                      {TIPO_DOCUMENTO_PACIENTE_LABELS[documento.tipo]} ·{" "}
                      {textosSaude.documentos.enviadoEm(
                        formatarDataSaude(documento.criadoEm.slice(0, 10)),
                        formatarTamanhoArquivo(documento.tamanhoBytes),
                      )}
                    </Text>
                    {confirmandoDocumentoId === documento.id ? (
                      <>
                        <Text style={estilos.confirmacao}>
                          {textosSaude.documentos.excluirTitulo}{" "}
                          {textosSaude.documentos.excluirDescricao}
                        </Text>
                        <View style={estilos.acoesLinha}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={excluindoId === documento.id}
                            onPress={() =>
                              void excluirDocumento(documento.id)
                            }
                            style={({ pressed }) => [
                              estilos.botaoPerigo,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text style={estilos.botaoPerigoTexto}>
                              {excluindoId === documento.id
                                ? textosSaude.documentos.excluindo
                                : textosSaude.documentos.excluirConfirmar}
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setConfirmandoDocumentoId(null)}
                            style={({ pressed }) => [
                              estilos.botaoTexto,
                              pressed && estilos.pressionado,
                            ]}
                          >
                            <Text style={estilos.botaoTextoRotulo}>
                              {textosSaude.documentos.cancelar}
                            </Text>
                          </Pressable>
                        </View>
                      </>
                    ) : null}
                  </View>
                  {confirmandoDocumentoId !== documento.id ? (
                    <Pressable
                      accessibilityLabel={`${textosSaude.documentos.excluir} ${documento.titulo}`}
                      accessibilityRole="button"
                      onPress={() => setConfirmandoDocumentoId(documento.id)}
                      style={({ pressed }) => [
                        estilos.botaoTexto,
                        pressed && estilos.pressionado,
                      ]}
                    >
                      <Text style={estilos.botaoTextoRotulo}>
                        {textosSaude.documentos.excluir}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </>
      )}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  voltar: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    marginBottom: tema.espacamentos.medio,
  },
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
  cartao: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.grande,
  },
  cartaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 6,
  },
  cartaoTituloMenor: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    marginBottom: 4,
  },
  cartaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  resumoPeso: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 4,
  },
  grafico: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    height: 104,
    marginTop: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.pequeno,
  },
  barra: {
    flex: 1,
    minWidth: 6,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  legenda: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    marginBottom: tema.espacamentos.pequeno,
  },
  espaco: { height: tema.espacamentos.medio },
  campoBloco: { marginBottom: tema.espacamentos.medio },
  rotulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginBottom: 6,
  },
  niveis: { flexDirection: "row", gap: tema.espacamentos.pequeno },
  nivel: {
    width: 48,
    height: 48,
    borderRadius: tema.raios.botao,
    borderWidth: 1,
    borderColor: tema.cores.borda,
    backgroundColor: tema.cores.superficie,
    alignItems: "center",
    justifyContent: "center",
  },
  nivelSelecionado: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  nivelTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  nivelTextoSelecionado: { color: tema.cores.sobrePrimaria },
  nivelDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    marginTop: 6,
  },
  tipoChip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.medio,
    borderRadius: tema.raios.botao,
    borderWidth: 1,
    borderColor: tema.cores.borda,
    backgroundColor: tema.cores.superficie,
  },
  tipoChipTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  linha: {
    flexDirection: "row",
    gap: tema.espacamentos.medio,
    paddingVertical: tema.espacamentos.pequeno,
    borderTopWidth: 1,
    borderTopColor: tema.cores.borda,
  },
  linhaTexto: { flex: 1 },
  linhaTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    marginBottom: 2,
  },
  confirmacao: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    lineHeight: 19,
    marginTop: tema.espacamentos.pequeno,
  },
  acoesLinha: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.medio,
    marginTop: tema.espacamentos.pequeno,
  },
  botaoPerigo: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.medio,
    borderRadius: tema.raios.botao,
    backgroundColor: tema.cores.erroFundo,
  },
  botaoPerigoTexto: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  botaoTexto: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  botaoTextoRotulo: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  avisoSucesso: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.primaria,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  avisoSucessoTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});
