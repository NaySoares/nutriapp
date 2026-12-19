import {
  CATEGORIA_REFEICAO_LABELS,
  nomeComPrefixo,
  type PacienteAppPerfilResponse,
} from "@salgaapp/shared";
import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  apiInicio,
  apiResumoDiarioOpcional,
  apiResumoMetasOpcional,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BarraAbas,
  BotaoPrimario,
  BotaoSecundario,
  BotaoTexto,
  CarregandoBloco,
  Cartao,
  CartaoAviso,
  EstadoVazio,
  Marca,
  Tela,
} from "../componentes/base";
import { descreverConsulta, formatarDataExtenso } from "../formatacao";
import { tema } from "../tema";
import { primeiroNome, textosAcesso, textosConta, textosInicio } from "../textos";
import { useDados } from "../useDados";
import { MetasDoDia } from "./metas";
import { ConteudoCompras, ConteudoPlano } from "./plano";

/**
 * Início do paciente já dentro do aplicativo (pacote 4, integrado ao
 * diário do pacote 5 e às metas do pacote 6): resumo do dia, plano
 * alimentar, lista de compras, diário e metas em abas.
 *
 * O resumo informa num relance (revenue-centric-design, dashboards —
 * hierarquia/escaneabilidade/ação): saudação, próxima refeição em
 * destaque, refeições do plano, diário e metas com os números reais
 * dos endpoints deles (falha de leitura vira convite sem número
 * inventado — ver resumoOpcional.ts), próxima consulta já marcada e
 * uma ação principal ("Ver meu plano"). Apple-design: resposta
 * imediata ao toque e alvos de 44pt+ nas abas e botões. Padrão
 * SalgaApp (skills/salgaapp-design): verde #287653, fundo #f6f8f5,
 * cartões brancos — na escala tipográfica do aplicativo (tema.ts),
 * não na escala 11/12/13px da web.
 *
 * Com o atendimento pausado, o aviso acolhedor aparece no topo, sem
 * motivo financeiro — e resumo, plano, compras, diário, metas e
 * saúde continuam liberados; nenhuma ação pausada (marcar consulta,
 * mensagem) é oferecida — mas o cartão da próxima consulta abre
 * "Minhas consultas" (pacote 8) também na pausa: já marcadas,
 * histórico e cancelar continuam; marcar nova pausa lá dentro.
 * A saúde (pacote 7) é tela própria aberta pelo cartão no resumo,
 * como o diário — sem aba nova.
 */

type Aba = "inicio" | "plano" | "compras" | "diario" | "metas";

function ConteudoResumo({
  perfil,
  aoVerPlano,
  aoVerCompras,
  aoAbrirDiario,
  aoAbrirConsultas,
  aoVerMetas,
  aoAbrirSaude,
  aoAbrirMensagens,
  aoAbrirAvisos,
}: {
  perfil: PacienteAppPerfilResponse;
  aoVerPlano: () => void;
  aoVerCompras: () => void;
  aoAbrirDiario: () => void;
  aoAbrirConsultas: () => void;
  aoVerMetas: () => void;
  aoAbrirSaude: () => void;
  aoAbrirMensagens: () => void;
  aoAbrirAvisos: () => void;
}) {
  const { comAccessToken } = useAutenticacao();
  const textos = textosInicio.resumo;
  const { estado, recarregar } = useDados(() =>
    comAccessToken(async (token) => {
      const inicio = await apiInicio(token);
      // Diário e metas reais, de forma resiliente: falha de leitura
      // não quebra o resumo nem vira número inventado.
      const [diario, metas] = await Promise.all([
        apiResumoDiarioOpcional(token, inicio.data),
        apiResumoMetasOpcional(token, inicio.data),
      ]);
      return { inicio, diario, metas };
    }),
  );

  if (estado.tipo === "carregando") {
    return <CarregandoBloco texto={textos.carregando} />;
  }
  if (estado.tipo === "erro") {
    return (
      <View>
        <AvisoErro mensagem={estado.mensagem} />
        <BotaoPrimario titulo={textos.tentarDeNovo} aoPressionar={recarregar} />
      </View>
    );
  }

  const { inicio, diario, metas } = estado.dados;
  const pausado = perfil.atendimento.estado === "pausado";

  return (
    <View>
      <Text style={estilos.titulo}>
        {textosAcesso.inicio.saudacao(primeiroNome(perfil.paciente.nome))}
      </Text>
      <Text style={estilos.descricao}>
        {textosAcesso.inicio.acompanhamento(
          nomeComPrefixo(
            perfil.nutricionista.nome,
            perfil.nutricionista.prefixoNome,
          ),
        )}{" "}
        {formatarDataExtenso(inicio.data)}.
      </Text>

      {pausado ? (
        <CartaoAviso
          titulo={textosAcesso.pausado.titulo}
          descricao={textosAcesso.pausado.descricao}
        />
      ) : null}

      {inicio.planoAtual === null ? (
        <EstadoVazio
          titulo={textos.semPlanoTitulo}
          descricao={textos.semPlanoDescricao}
        />
      ) : (
        <View>
          {inicio.proximaRefeicao ? (
            <Cartao destaque>
              <Text style={estilos.destaqueRotulo}>
                {textos.proximaRefeicao}
                {inicio.proximaRefeicao.horario
                  ? ` · ${inicio.proximaRefeicao.horario}`
                  : ""}
              </Text>
              <Text style={estilos.destaqueNome}>
                {inicio.proximaRefeicao.nome}
              </Text>
              <Text style={estilos.destaqueDescricao}>
                {CATEGORIA_REFEICAO_LABELS[inicio.proximaRefeicao.categoria]}{" "}
                do seu plano {inicio.planoAtual.nome}.
              </Text>
            </Cartao>
          ) : null}

          <Cartao titulo={textos.refeicoesDoPlano}>
            {inicio.refeicoesHoje.map((refeicao, indice) => (
              <View
                key={refeicao.id}
                style={[
                  estilos.refeicaoLinha,
                  indice > 0 && estilos.refeicaoComDivisor,
                ]}
              >
                <Text style={estilos.refeicaoNome}>{refeicao.nome}</Text>
                <Text style={estilos.refeicaoHorario}>
                  {refeicao.horario ?? textos.semHorario}
                </Text>
              </View>
            ))}
            <BotaoPrimario titulo={textos.verPlano} aoPressionar={aoVerPlano} />
            <BotaoTexto
              titulo={textos.listaCompras}
              aoPressionar={aoVerCompras}
            />
          </Cartao>
        </View>
      )}

      <Cartao titulo={textos.diarioMetasTitulo}>
        {diario || metas ? (
          <View>
            {diario ? (
              <Text style={estilos.cartaoTexto}>
                {textos.diarioRegistradas(diario.refeicoesRegistradas)}
              </Text>
            ) : null}
            {metas && metas.total > 0 ? (
              <View>
                <Text style={estilos.cartaoTexto}>
                  {textos.metasProgresso(metas.concluidas, metas.total)}
                </Text>
                {(metas.itens ?? []).map((meta) => (
                  <Text key={meta.titulo} style={estilos.metaLinha}>
                    {meta.concluida ? "✓ " : "○ "}
                    {meta.titulo}
                  </Text>
                ))}
              </View>
            ) : metas ? (
              <Text style={estilos.cartaoTexto}>{textos.semMetas}</Text>
            ) : null}
          </View>
        ) : (
          <Text style={estilos.cartaoTexto}>
            {textos.diarioMetasDescricao}
          </Text>
        )}
        <BotaoTexto titulo={textos.abrirDiario} aoPressionar={aoAbrirDiario} />
        <BotaoTexto titulo={textos.verMetas} aoPressionar={aoVerMetas} />
      </Cartao>

      <Cartao titulo={textos.saudeTitulo}>
        <Text style={estilos.cartaoTexto}>{textos.saudeDescricao}</Text>
        <BotaoTexto titulo={textos.verSaude} aoPressionar={aoAbrirSaude} />
      </Cartao>

      {/* Mensagens (pacote 9): abre também na pausa — o histórico
          continua legível e só o envio pausa, com aviso lá dentro. */}
      <Cartao titulo={textos.mensagensTitulo}>
        <Text style={estilos.cartaoTexto}>{textos.mensagensDescricao}</Text>
        <BotaoTexto titulo={textos.verMensagens} aoPressionar={aoAbrirMensagens} />
      </Cartao>

      {/* Avisos (pacote 10): preferências e silêncio também na pausa. */}
      <Cartao titulo={textos.avisosTitulo}>
        <Text style={estilos.cartaoTexto}>{textos.avisosDescricao}</Text>
        <BotaoTexto titulo={textos.verAvisos} aoPressionar={aoAbrirAvisos} />
      </Cartao>

      <Cartao titulo={textos.proximaConsulta}>
        {inicio.proximaConsulta ? (
          <View>
            <Text style={estilos.destaqueNome}>
              {formatarDataExtenso(inicio.proximaConsulta.data)} ·{" "}
              {inicio.proximaConsulta.horario}
            </Text>
            <Text style={estilos.cartaoTexto}>
              {descreverConsulta(inicio.proximaConsulta)}
            </Text>
          </View>
        ) : (
          <Text style={estilos.cartaoTexto}>{textos.semConsulta}</Text>
        )}
        {/* Consultas (pacote 8): entrada pelo cartão, sem aba nova —
            abre também na pausa (já marcadas/histórico/cancelar). */}
        <BotaoPrimario
          titulo={textosInicio.botaoConsultas}
          aoPressionar={aoAbrirConsultas}
        />
      </Cartao>
    </View>
  );
}

export function TelaInicioLogado({
  perfil,
  aoAbrirDiario,
  aoAbrirConsultas,
  aoAbrirSaude,
  aoAbrirMensagens,
  aoAbrirAvisos,
  aoAbrirConta,
}: {
  perfil: PacienteAppPerfilResponse;
  aoAbrirDiario: () => void;
  aoAbrirConsultas: () => void;
  aoAbrirSaude: () => void;
  aoAbrirMensagens: () => void;
  aoAbrirAvisos: () => void;
  aoAbrirConta: () => void;
}) {
  const { sair } = useAutenticacao();
  const [aba, setAba] = useState<Aba>("inicio");
  const [anteriorId, setAnteriorId] = useState<string | null>(null);
  const [saindo, setSaindo] = useState(false);
  // Remontar o conteúdo ao puxar para atualizar recarrega os dados.
  const [versao, setVersao] = useState(0);

  async function aoSair() {
    setSaindo(true);
    try {
      await sair();
    } finally {
      setSaindo(false);
    }
  }

  return (
    <Tela aoAtualizar={() => setVersao((valor) => valor + 1)}>
      <Marca />
      <BarraAbas
        abas={[
          { id: "inicio", titulo: textosInicio.abas.inicio },
          { id: "plano", titulo: textosInicio.abas.plano },
          { id: "compras", titulo: textosInicio.abas.compras },
          { id: "diario", titulo: textosInicio.abas.diario },
          { id: "metas", titulo: textosInicio.abas.metas },
        ]}
        ativa={aba}
        aoTrocar={(nova) =>
          // O diário é tela própria (calendário/formulário): a aba
          // abre a tela e voltar retorna ao início.
          nova === "diario" ? aoAbrirDiario() : setAba(nova)
        }
      />
      <View key={`${aba}-${versao}`}>
        {aba === "inicio" ? (
          <ConteudoResumo
            perfil={perfil}
            aoVerPlano={() => setAba("plano")}
            aoVerCompras={() => setAba("compras")}
            aoAbrirDiario={aoAbrirDiario}
            aoAbrirConsultas={aoAbrirConsultas}
            aoVerMetas={() => setAba("metas")}
            aoAbrirSaude={aoAbrirSaude}
            aoAbrirMensagens={aoAbrirMensagens}
            aoAbrirAvisos={aoAbrirAvisos}
          />
        ) : aba === "plano" ? (
          <ConteudoPlano
            anteriorId={anteriorId}
            aoSelecionarAnterior={setAnteriorId}
          />
        ) : aba === "metas" ? (
          <MetasDoDia />
        ) : (
          <ConteudoCompras />
        )}
      </View>
      <Text style={estilos.rodape}>{textosInicio.rodape}</Text>
      {/* Conta e direitos (pacote 11): também na pausa — são do paciente. */}
      <BotaoSecundario
        titulo={textosConta.botaoInicio}
        aoPressionar={aoAbrirConta}
      />
      <BotaoSecundario
        titulo={
          saindo ? textosAcesso.inicio.saindo : textosAcesso.inicio.botaoSair
        }
        desabilitado={saindo}
        aoPressionar={() => void aoSair()}
      />
    </Tela>
  );
}

/**
 * Atendimento encerrado (conta da nutricionista deletada): aviso
 * claro, caminho de resgate dos dados (LGPD) pelo suporte e saída.
 * Nenhum dado do acompanhamento é mostrado aqui.
 */
export function TelaAtendimentoEncerrado({
  perfil,
}: {
  perfil: PacienteAppPerfilResponse;
}) {
  const { sair } = useAutenticacao();
  const [saindo, setSaindo] = useState(false);
  const suporteEmail = perfil.atendimento.suporteEmail;

  async function aoSair() {
    setSaindo(true);
    try {
      await sair();
    } finally {
      setSaindo(false);
    }
  }

  return (
    <Tela>
      <Marca />
      <Text style={estilos.titulo}>{textosAcesso.encerrado.titulo}</Text>
      <Text style={estilos.descricao}>{textosAcesso.encerrado.descricao}</Text>
      <Text style={estilos.suporteEmail}>{suporteEmail}</Text>
      <BotaoPrimario
        titulo={textosAcesso.encerrado.botaoSuporte}
        aoPressionar={() =>
          void Linking.openURL(
            `mailto:${suporteEmail}?subject=${encodeURIComponent(
              "Resgate das minhas informações — aplicativo do paciente",
            )}`,
          )
        }
      />
      <BotaoSecundario
        titulo={
          saindo ? textosAcesso.inicio.saindo : textosAcesso.encerrado.botaoSair
        }
        desabilitado={saindo}
        aoPressionar={() => void aoSair()}
      />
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
  destaqueRotulo: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  destaqueNome: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 4,
  },
  destaqueDescricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
  },
  refeicaoLinha: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.medio,
    paddingVertical: tema.espacamentos.pequeno,
  },
  refeicaoComDivisor: {
    borderTopWidth: 1,
    borderTopColor: tema.cores.borda,
  },
  refeicaoNome: {
    flex: 1,
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
    lineHeight: 21,
  },
  refeicaoHorario: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  cartaoTexto: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
  },
  metaLinha: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    lineHeight: 24,
    marginTop: 4,
  },
  rodape: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    textAlign: "center",
    marginTop: tema.espacamentos.grande,
    marginBottom: tema.espacamentos.medio,
  },
  suporteEmail: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: tema.espacamentos.pequeno,
  },
});
