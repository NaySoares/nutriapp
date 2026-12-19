import {
  CATEGORIA_REFEICAO_LABELS,
  formatarGramasPaciente,
  formatarPorcaoPaciente,
  type ItemListaComprasPaciente,
  type PlanoPacienteApp,
  type RefeicaoPlanoPaciente,
} from "@salgaapp/shared";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  apiLimparListaCompras,
  apiListaCompras,
  apiMarcarItemListaCompras,
  apiPlano,
  apiPlanoDetalhe,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  BotaoTexto,
  CarregandoBloco,
  Cartao,
  EstadoVazio,
} from "../componentes/base";
import { formatarDataHoraCurta } from "../formatacao";
import { tema } from "../tema";
import { textosInicio } from "../textos";
import { useDados } from "../useDados";

/**
 * Plano alimentar do paciente (pacote 4): plano atual com medidas
 * caseiras e substituições, planos anteriores em leitura e a lista de
 * compras marcável derivada do plano atual.
 *
 * Hierarquia (revenue-centric-design, dashboards): o que importa vem
 * primeiro e grande — nome do plano e refeições; cada cartão tem no
 * máximo uma ação em destaque; estado vazio guia com o que vem.
 * Resposta imediata ao toque e alvos de 44pt+ (apple-design).
 * Atendimento pausado não bloqueia nada aqui.
 */

function BlocoRefeicao({ refeicao }: { refeicao: RefeicaoPlanoPaciente }) {
  const textos = textosInicio.plano;
  return (
    <Cartao>
      <Text style={estilos.refeicaoMeta}>
        {CATEGORIA_REFEICAO_LABELS[refeicao.categoria]}
        {refeicao.horario ? ` · ${refeicao.horario}` : ""}
      </Text>
      <Text style={estilos.refeicaoNome}>{refeicao.nome}</Text>
      {refeicao.descricao ? (
        <Text style={estilos.refeicaoDescricao}>{refeicao.descricao}</Text>
      ) : null}
      {refeicao.itens.length === 0 ? (
        <Text style={estilos.semItens}>{textos.semItens}</Text>
      ) : (
        refeicao.itens.map((item, indice) => (
          <View
            key={`${item.nome}-${indice}`}
            style={[
              estilos.item,
              indice > 0 && estilos.itemComDivisor,
            ]}
          >
            <View style={estilos.itemLinha}>
              <Text style={estilos.itemNome}>{item.nome}</Text>
              <Text style={estilos.itemPorcao}>
                {formatarPorcaoPaciente(item.porcao)}
              </Text>
            </View>
            {item.composicao && item.composicao.length > 0 ? (
              <View style={estilos.detalhe}>
                <Text style={estilos.detalheTitulo}>{textos.oQueVaiNela}</Text>
                {item.composicao.map((alimento, i) => (
                  <View key={`${alimento.nome}-${i}`} style={estilos.itemLinha}>
                    <Text style={estilos.detalheNome}>{alimento.nome}</Text>
                    <Text style={estilos.detalhePorcao}>
                      {formatarPorcaoPaciente(alimento.porcao)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {item.substitutos.length > 0 ? (
              <View style={estilos.detalhe}>
                <Text style={estilos.detalheTitulo}>
                  {textos.podeTrocarPor}
                </Text>
                {item.substitutos.map((substituto, i) => (
                  <View
                    key={`${substituto.nome}-${i}`}
                    style={estilos.itemLinha}
                  >
                    <Text style={estilos.detalheNome}>{substituto.nome}</Text>
                    <Text style={estilos.detalhePorcao}>
                      {formatarPorcaoPaciente(substituto.porcao)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))
      )}
    </Cartao>
  );
}

function BlocoPlano({ plano }: { plano: PlanoPacienteApp }) {
  const textos = textosInicio.plano;
  return (
    <View>
      <Text style={estilos.planoNome}>{plano.nome}</Text>
      <Text style={estilos.planoMeta}>
        {textos.atualizadoEm(formatarDataHoraCurta(plano.atualizadoEm))}
        {plano.objetivo ? ` · ${plano.objetivo}` : ""}
      </Text>
      {plano.descricao ? (
        <Cartao titulo={textos.observacoes} descricao={plano.descricao} />
      ) : null}
      {plano.refeicoes.map((refeicao) => (
        <BlocoRefeicao key={refeicao.id} refeicao={refeicao} />
      ))}
    </View>
  );
}

function TelaPlanoAnterior({
  planoId,
  aoVoltar,
}: {
  planoId: string;
  aoVoltar: () => void;
}) {
  const { comAccessToken } = useAutenticacao();
  const { estado, recarregar } = useDados(() =>
    comAccessToken((token) => apiPlanoDetalhe(token, planoId)),
  );
  const textos = textosInicio.plano;

  return (
    <View>
      <BotaoTexto titulo={`‹ ${textos.voltar}`} aoPressionar={aoVoltar} />
      <Text style={estilos.anteriorAviso}>{textos.anteriorLeitura}</Text>
      {estado.tipo === "carregando" ? (
        <CarregandoBloco texto={textos.carregando} />
      ) : estado.tipo === "erro" ? (
        <View>
          <AvisoErro mensagem={estado.mensagem} />
          <BotaoPrimario
            titulo={textosInicio.resumo.tentarDeNovo}
            aoPressionar={recarregar}
          />
        </View>
      ) : (
        <BlocoPlano plano={estado.dados.plano} />
      )}
    </View>
  );
}

export function ConteudoPlano({
  anteriorId,
  aoSelecionarAnterior,
}: {
  anteriorId: string | null;
  aoSelecionarAnterior: (id: string | null) => void;
}) {
  const { comAccessToken } = useAutenticacao();
  const { estado, recarregar } = useDados(() =>
    comAccessToken((token) => apiPlano(token)),
  );
  const textos = textosInicio.plano;

  if (anteriorId) {
    return (
      <TelaPlanoAnterior
        planoId={anteriorId}
        aoVoltar={() => aoSelecionarAnterior(null)}
      />
    );
  }
  if (estado.tipo === "carregando") {
    return <CarregandoBloco texto={textos.carregando} />;
  }
  if (estado.tipo === "erro") {
    return (
      <View>
        <AvisoErro mensagem={estado.mensagem} />
        <BotaoPrimario
          titulo={textosInicio.resumo.tentarDeNovo}
          aoPressionar={recarregar}
        />
      </View>
    );
  }

  const { plano, anteriores } = estado.dados;
  return (
    <View>
      <Text style={estilos.titulo}>{textos.titulo}</Text>
      {plano ? (
        <BlocoPlano plano={plano} />
      ) : (
        <EstadoVazio
          titulo={textos.semPlanoTitulo}
          descricao={textos.semPlanoDescricao}
        />
      )}
      {anteriores.length > 0 ? (
        <View>
          <Text style={estilos.secaoTitulo}>{textos.anteriores}</Text>
          <Text style={estilos.secaoDescricao}>
            {textos.anterioresDescricao}
          </Text>
          {anteriores.map((anterior) => (
            <Cartao key={anterior.id}>
              <View style={estilos.itemLinha}>
                <View style={estilos.anteriorTexto}>
                  <Text style={estilos.itemNome}>{anterior.nome}</Text>
                  <Text style={estilos.planoMeta}>
                    {textos.atualizadoEm(
                      formatarDataHoraCurta(anterior.atualizadoEm),
                    )}
                  </Text>
                </View>
                <BotaoTexto
                  titulo={textos.verAnterior}
                  aoPressionar={() => aoSelecionarAnterior(anterior.id)}
                />
              </View>
            </Cartao>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ItemCompras({
  item,
  dias,
  salvando,
  aoAlternar,
}: {
  item: ItemListaComprasPaciente;
  dias: 1 | 7;
  salvando: boolean;
  aoAlternar: () => void;
}) {
  const textos = textosInicio.compras;
  const refeicoes = [...new Set(item.ocorrencias.map((o) => o.refeicaoNome))];
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.marcado, disabled: salvando }}
      accessibilityLabel={item.nome}
      disabled={salvando}
      onPress={aoAlternar}
      style={({ pressed }) => [
        estilos.compraItem,
        item.marcado && estilos.compraItemMarcado,
        pressed && estilos.pressionado,
        salvando && estilos.salvando,
      ]}
    >
      <View
        style={[
          estilos.caixaMarcacao,
          item.marcado && estilos.caixaMarcacaoMarcada,
        ]}
      >
        {item.marcado ? <Text style={estilos.caixaMarcacaoTexto}>✓</Text> : null}
      </View>
      <View style={estilos.compraTexto}>
        <Text
          style={[
            estilos.itemNome,
            item.marcado && estilos.compraNomeMarcado,
          ]}
        >
          {item.nome}
        </Text>
        <Text style={estilos.planoMeta}>
          {textos.apareceEm(refeicoes.join(", "))}
        </Text>
      </View>
      <View style={estilos.compraQuantidade}>
        <Text style={estilos.itemPorcao}>
          {formatarGramasPaciente(item.gramasPorDia * dias)}
        </Text>
        <Text style={estilos.planoMeta}>
          {dias === 1 ? textos.quantidadeDia : textos.quantidadeSemana}
        </Text>
      </View>
    </Pressable>
  );
}

export function ConteudoCompras() {
  const { comAccessToken } = useAutenticacao();
  const { estado, recarregar } = useDados(() =>
    comAccessToken((token) => apiListaCompras(token)),
  );
  const [dias, setDias] = useState<1 | 7>(1);
  const [marcadosLocais, setMarcadosLocais] = useState<
    Record<string, boolean>
  >({});
  const [salvandoChave, setSalvandoChave] = useState<string | null>(null);
  const [limpando, setLimpando] = useState(false);
  const [erroMarcacao, setErroMarcacao] = useState<string | null>(null);
  const textos = textosInicio.compras;

  if (estado.tipo === "carregando") {
    return <CarregandoBloco texto={textos.carregando} />;
  }
  if (estado.tipo === "erro") {
    return (
      <View>
        <AvisoErro mensagem={estado.mensagem} />
        <BotaoPrimario
          titulo={textosInicio.resumo.tentarDeNovo}
          aoPressionar={recarregar}
        />
      </View>
    );
  }

  const dados = estado.dados;
  const itens = dados.itens.map((item) => ({
    ...item,
    marcado: marcadosLocais[item.chave] ?? item.marcado,
  }));
  const totalMarcados = itens.filter((item) => item.marcado).length;

  async function alternar(item: ItemListaComprasPaciente) {
    const novoValor = !item.marcado;
    // Resposta imediata ao toque; se a API recusar, volta e avisa.
    setMarcadosLocais((anterior) => ({ ...anterior, [item.chave]: novoValor }));
    setErroMarcacao(null);
    setSalvandoChave(item.chave);
    try {
      await comAccessToken((token) =>
        apiMarcarItemListaCompras(token, item.chave, novoValor),
      );
    } catch {
      setMarcadosLocais((anterior) => ({
        ...anterior,
        [item.chave]: item.marcado,
      }));
      setErroMarcacao(textos.erroMarcar);
    } finally {
      setSalvandoChave(null);
    }
  }

  async function desmarcarTudo() {
    setLimpando(true);
    setErroMarcacao(null);
    try {
      await comAccessToken((token) => apiLimparListaCompras(token));
      setMarcadosLocais(
        Object.fromEntries(itens.map((item) => [item.chave, false])),
      );
    } catch {
      setErroMarcacao(textos.erroMarcar);
    } finally {
      setLimpando(false);
    }
  }

  return (
    <View>
      <Text style={estilos.titulo}>{textos.titulo}</Text>
      {dados.planoId === null || dados.planoNome === null ? (
        <EstadoVazio
          titulo={textos.semPlanoTitulo}
          descricao={textos.semPlanoDescricao}
        />
      ) : itens.length === 0 ? (
        <EstadoVazio
          titulo={textos.listaVaziaTitulo}
          descricao={textos.listaVaziaDescricao}
        />
      ) : (
        <View>
          <Text style={estilos.secaoDescricao}>
            {textos.descricao(dados.planoNome)}
          </Text>
          <View style={estilos.periodo}>
            {([1, 7] as const).map((opcao) => (
              <Pressable
                key={opcao}
                accessibilityRole="button"
                accessibilityState={{ selected: dias === opcao }}
                onPress={() => setDias(opcao)}
                style={({ pressed }) => [
                  estilos.periodoOpcao,
                  dias === opcao && estilos.periodoOpcaoAtiva,
                  pressed && estilos.pressionado,
                ]}
              >
                <Text
                  style={[
                    estilos.periodoTexto,
                    dias === opcao && estilos.periodoTextoAtivo,
                  ]}
                >
                  {opcao === 1 ? textos.paraUmDia : textos.paraSeteDias}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={estilos.progresso}>
            {textos.progresso(totalMarcados, itens.length)}
          </Text>
          {erroMarcacao ? <AvisoErro mensagem={erroMarcacao} /> : null}
          {itens.map((item) => (
            <ItemCompras
              key={item.chave}
              item={item}
              dias={dias}
              salvando={salvandoChave === item.chave}
              aoAlternar={() => void alternar(item)}
            />
          ))}
          {totalMarcados > 0 ? (
            <BotaoSecundario
              titulo={limpando ? textos.desmarcando : textos.desmarcarTudo}
              desabilitado={limpando}
              aoPressionar={() => void desmarcarTudo()}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.titulo,
    fontWeight: "700",
    lineHeight: 34,
    letterSpacing: -0.4,
    marginBottom: tema.espacamentos.medio,
  },
  planoNome: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 4,
  },
  planoMeta: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 19,
  },
  secaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginTop: tema.espacamentos.grande,
    marginBottom: 4,
  },
  secaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    marginBottom: tema.espacamentos.medio,
  },
  anteriorAviso: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    marginBottom: tema.espacamentos.medio,
  },
  anteriorTexto: { flex: 1 },
  refeicaoMeta: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  refeicaoNome: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: tema.espacamentos.pequeno,
  },
  refeicaoDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    marginBottom: tema.espacamentos.pequeno,
  },
  semItens: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
  },
  item: { paddingVertical: tema.espacamentos.pequeno },
  itemComDivisor: {
    borderTopWidth: 1,
    borderTopColor: tema.cores.borda,
  },
  itemLinha: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: tema.espacamentos.medio,
  },
  itemNome: {
    flex: 1,
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    lineHeight: 21,
  },
  itemPorcao: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
    textAlign: "right",
  },
  detalhe: {
    marginTop: tema.espacamentos.pequeno,
    marginLeft: tema.espacamentos.medio,
    paddingLeft: tema.espacamentos.medio,
    borderLeftWidth: 2,
    borderLeftColor: tema.cores.destaqueFundo,
  },
  detalheTitulo: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    marginBottom: 4,
  },
  detalheNome: {
    flex: 1,
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  detalhePorcao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    textAlign: "right",
  },
  periodo: {
    flexDirection: "row",
    gap: tema.espacamentos.pequeno,
    marginBottom: tema.espacamentos.medio,
  },
  periodoOpcao: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tema.raios.botao,
    borderWidth: 1,
    borderColor: tema.cores.borda,
    backgroundColor: tema.cores.superficie,
  },
  periodoOpcaoAtiva: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  periodoTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  periodoTextoAtivo: { color: tema.cores.sobrePrimaria, fontWeight: "700" },
  progresso: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginBottom: tema.espacamentos.medio,
  },
  compraItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.medio,
    minHeight: 56,
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.pequeno,
  },
  compraItemMarcado: { backgroundColor: tema.cores.destaqueFundo },
  caixaMarcacao: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: tema.cores.borda,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tema.cores.superficie,
  },
  caixaMarcacaoMarcada: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  caixaMarcacaoTexto: {
    color: tema.cores.sobrePrimaria,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  compraTexto: { flex: 1 },
  compraNomeMarcado: {
    color: tema.cores.textoSuave,
    textDecorationLine: "line-through",
  },
  compraQuantidade: { alignItems: "flex-end" },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  salvando: { opacity: 0.6 },
});
