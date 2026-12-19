import type {
  MetaPaciente,
  MetasPacienteResponse,
} from "@salgaapp/shared";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { apiDesfazerMeta, apiMetas, apiRegistrarMeta, ErroApi } from "../api";
import { useAutenticacao } from "../autenticacao";
import { AvisoErro, BotaoPrimario, CampoTexto } from "../componentes/base";
import { tema } from "../tema";
import { textosMetas } from "../textos";

/**
 * Metas do dia no início do aplicativo (pacote 6 — ver
 * docs/decisoes.md). Hierarquia simples (revenue-centric-design:
 * informar num relance, sem monte de medidores): título, resumo do
 * caminho e um cartão por meta com barra de progresso e a ação de
 * anotar. Resposta imediata ao toque (apple-design) e nenhum
 * controle morto: anotar valida antes de enviar, desfazer sempre
 * aparece quando há anotação, erro tem tentar de novo.
 *
 * Sem tom punitivo e sem ranking: não anotar é "ainda não anotou",
 * acima da faixa é neutro e a barra nunca passa de 100%.
 * Atendimento pausado não bloqueia metas — são do paciente.
 *
 * Calorias e proteína são automáticas do diário (fechamento de
 * 2026-12-19): sem campo de anotação, com a explicação na tela e o
 * aviso de itens sem valores que ficaram fora da soma.
 */

function textoAlvo(meta: MetaPaciente): string | null {
  if (meta.tipo === "faixa" && meta.alvoMin != null && meta.alvoMax != null) {
    return textosMetas.alvoFaixa(meta.alvoMin, meta.alvoMax, meta.unidade);
  }
  if (meta.tipo === "minimo" && meta.alvoValor != null) {
    return textosMetas.alvoMinimo(meta.alvoValor, meta.unidade);
  }
  if (meta.tipo === "quantidade" && meta.alvoValor != null) {
    return textosMetas.alvoQuantidade(meta.alvoValor, meta.unidade);
  }
  return null;
}

function formatarData(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function MetasDoDia() {
  const { accessToken } = useAutenticacao();
  const [dados, setDados] = useState<MetasPacienteResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [errosCampo, setErrosCampo] = useState<Record<string, string>>({});
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const token = accessToken();
    if (!token) {
      setCarregando(false);
      return;
    }
    try {
      setDados(await apiMetas(token));
    } catch (reason) {
      setErro(
        reason instanceof ErroApi ? reason.message : textosMetas.erro,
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
        const resposta = await apiMetas(token);
        if (ativo) setDados(resposta);
      } catch (reason) {
        if (ativo) {
          setErro(
            reason instanceof ErroApi ? reason.message : textosMetas.erro,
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

  async function executar(
    meta: MetaPaciente,
    acao: (token: string) => Promise<MetasPacienteResponse>,
  ) {
    const token = accessToken();
    if (!token || salvandoId) return;
    setSalvandoId(meta.id);
    setErro(null);
    try {
      setDados(await acao(token));
      setErrosCampo((atual) => ({ ...atual, [meta.id]: "" }));
    } catch (reason) {
      setErro(reason instanceof ErroApi ? reason.message : textosMetas.erro);
    } finally {
      setSalvandoId(null);
    }
  }

  function anotarValor(meta: MetaPaciente) {
    const texto = (valores[meta.id] ?? "").trim().replace(",", ".");
    const valor = Number(texto);
    // Validação antes de qualquer envio/loading.
    if (texto === "" || Number.isNaN(valor) || valor < 0) {
      setErrosCampo((atual) => ({
        ...atual,
        [meta.id]: textosMetas.valorInvalido,
      }));
      return;
    }
    void executar(meta, (token) =>
      apiRegistrarMeta(token, meta.id, { valor }),
    );
  }

  function anotarNota(meta: MetaPaciente) {
    const nota = (notas[meta.id] ?? "").trim();
    if (!nota) {
      setErrosCampo((atual) => ({
        ...atual,
        [meta.id]: textosMetas.notaVazia,
      }));
      return;
    }
    void executar(meta, (token) =>
      apiRegistrarMeta(token, meta.id, { nota }),
    );
  }

  return (
    <View style={estilos.bloco}>
      <Text style={estilos.titulo}>{textosMetas.titulo}</Text>
      <Text style={estilos.descricao}>{textosMetas.descricao}</Text>

      {carregando ? (
        <Text style={estilos.textoSuave}>{textosMetas.carregando}</Text>
      ) : erro && !dados ? (
        <>
          <AvisoErro mensagem={erro} />
          <BotaoPrimario
            titulo={textosMetas.tentarDeNovo}
            aoPressionar={() => {
              setCarregando(true);
              setErro(null);
              void carregar();
            }}
          />
        </>
      ) : dados && dados.metas.length === 0 ? (
        <View style={estilos.cartao}>
          <Text style={estilos.cartaoTitulo}>{textosMetas.vazioTitulo}</Text>
          <Text style={estilos.cartaoDescricao}>
            {textosMetas.vazioDescricao}
          </Text>
        </View>
      ) : dados ? (
        <>
          <Text style={estilos.resumo}>
            {textosMetas.resumo(dados.resumo.alcancadas, dados.resumo.total)}
          </Text>
          {erro ? <AvisoErro mensagem={erro} /> : null}
          {dados.metas.map((meta) => {
            const progresso = meta.progresso;
            const registro = progresso.registro;
            const salvando = salvandoId === meta.id;
            const alvo = textoAlvo(meta);
            return (
              <View key={meta.id} style={estilos.cartao}>
                <Text style={estilos.cartaoTitulo}>{meta.titulo}</Text>
                <Text style={estilos.cartaoDescricao}>{meta.descricao}</Text>
                {meta.observacao ? (
                  <Text style={estilos.recado}>
                    “{meta.observacao}”
                  </Text>
                ) : null}
                {alvo ? <Text style={estilos.alvo}>{alvo}</Text> : null}

                {progresso.percentual != null ? (
                  <View
                    accessibilityRole="progressbar"
                    accessibilityValue={{
                      min: 0,
                      max: 100,
                      now: progresso.percentual,
                    }}
                    style={estilos.barraFundo}
                  >
                    <View
                      style={[
                        estilos.barra,
                        { width: `${progresso.percentual}%` },
                      ]}
                    />
                  </View>
                ) : null}
                <Text style={estilos.estado}>
                  {progresso.valorAtual != null && meta.unidade
                    ? meta.fonte === "diario"
                      ? `${progresso.valorAtual} ${meta.unidade} somado do diário hoje. `
                      : `${progresso.valorAtual} ${meta.unidade} anotado${meta.frequencia === "semanal" ? " nesta semana" : " hoje"}. `
                    : ""}
                  {meta.fonte === "diario" &&
                  progresso.estado === "ainda_nao_anotado"
                    ? textosMetas.automaticaDiarioSemRegistro
                    : textosMetas.estados[progresso.estado]}
                </Text>
                {meta.fonte === "diario" ? (
                  <Text style={estilos.estado}>
                    {textosMetas.automaticaDiario}
                    {progresso.diario &&
                    progresso.diario.itensSemDados > 0
                      ? ` ${textosMetas.itensSemDadosDiario(progresso.diario.itensSemDados)}`
                      : ""}
                  </Text>
                ) : null}
                {registro?.nota ? (
                  <Text style={estilos.notaAnotada}>“{registro.nota}”</Text>
                ) : null}
                {meta.tipo === "automatica" &&
                progresso.consulta?.proximaData ? (
                  <Text style={estilos.estado}>
                    {textosMetas.proximaConsulta(
                      formatarData(progresso.consulta.proximaData),
                      progresso.consulta.proximaHorario,
                    )}
                  </Text>
                ) : null}

                {meta.pedeValor ? (
                  <>
                    <CampoTexto
                      rotulo={
                        meta.codigo === "pesar_semanal"
                          ? textosMetas.rotuloPeso
                          : textosMetas.rotuloValor(meta.unidade)
                      }
                      erro={errosCampo[meta.id] || null}
                      keyboardType="decimal-pad"
                      placeholder={
                        registro?.valor != null
                          ? String(registro.valor)
                          : undefined
                      }
                      value={valores[meta.id] ?? ""}
                      onChangeText={(valor) =>
                        setValores((atual) => ({ ...atual, [meta.id]: valor }))
                      }
                    />
                    <BotaoPrimario
                      titulo={
                        salvando
                          ? textosMetas.anotando
                          : registro
                            ? textosMetas.atualizar
                            : textosMetas.anotar
                      }
                      desabilitado={salvando}
                      aoPressionar={() => anotarValor(meta)}
                    />
                  </>
                ) : meta.permiteNota ? (
                  <>
                    <CampoTexto
                      rotulo={textosMetas.rotuloNota}
                      erro={errosCampo[meta.id] || null}
                      multiline
                      value={notas[meta.id] ?? ""}
                      onChangeText={(valor) =>
                        setNotas((atual) => ({ ...atual, [meta.id]: valor }))
                      }
                    />
                    <BotaoPrimario
                      titulo={
                        salvando
                          ? textosMetas.anotando
                          : registro
                            ? textosMetas.atualizar
                            : (meta.rotuloMarcar ?? textosMetas.anotar)
                      }
                      desabilitado={salvando}
                      aoPressionar={() => anotarNota(meta)}
                    />
                  </>
                ) : meta.tipo === "sim_nao" && !registro ? (
                  <BotaoPrimario
                    titulo={
                      salvando
                        ? textosMetas.anotando
                        : (meta.rotuloMarcar ?? textosMetas.anotar)
                    }
                    desabilitado={salvando}
                    aoPressionar={() =>
                      void executar(meta, (token) =>
                        apiRegistrarMeta(token, meta.id, { feito: true }),
                      )
                    }
                  />
                ) : null}

                {registro &&
                meta.tipo !== "automatica" &&
                meta.fonte !== "diario" ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={salvando}
                    onPress={() =>
                      void executar(meta, (token) =>
                        apiDesfazerMeta(token, meta.id),
                      )
                    }
                    style={({ pressed }) => [
                      estilos.desfazer,
                      pressed && estilos.pressionado,
                    ]}
                  >
                    <Text style={estilos.desfazerTexto}>
                      {textosMetas.desfazer}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginBottom: tema.espacamentos.grande },
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 4,
  },
  descricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
    marginBottom: tema.espacamentos.medio,
  },
  resumo: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    lineHeight: 21,
    marginBottom: tema.espacamentos.medio,
  },
  textoSuave: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
  },
  cartao: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  cartaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "600",
    marginBottom: 4,
  },
  cartaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  recado: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontStyle: "italic",
    lineHeight: 21,
    marginTop: tema.espacamentos.pequeno,
  },
  alvo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginTop: tema.espacamentos.pequeno,
  },
  barraFundo: {
    height: 8,
    borderRadius: 4,
    backgroundColor: tema.cores.borda,
    overflow: "hidden",
    marginTop: tema.espacamentos.medio,
  },
  barra: {
    height: 8,
    borderRadius: 4,
    backgroundColor: tema.cores.primaria,
  },
  estado: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 19,
    marginTop: tema.espacamentos.pequeno,
  },
  notaAnotada: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontStyle: "italic",
    marginTop: tema.espacamentos.pequeno,
  },
  desfazer: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: tema.espacamentos.pequeno,
  },
  desfazerTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});
