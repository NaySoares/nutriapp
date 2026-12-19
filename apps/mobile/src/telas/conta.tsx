import {
  TERMO_SECOES,
  TERMO_TITULO,
  nomeComPrefixo,
  textoTermo,
  type PacienteAppContaResponse,
} from "@salgaapp/shared";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  apiConta,
  apiTrocarSenha,
  ehSessaoExpirada,
  ErroApi,
  mensagemAmigavel,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  formatarDataHora,
  linhasDadosConta,
  linkPedidoLgpd,
  type TipoPedidoConta,
} from "../conta";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
  Marca,
  Tela,
} from "../componentes/base";
import { tema } from "../tema";
import { textosConta } from "../textos";
import { validarTrocaSenha } from "../validacao";

/**
 * Conta e direitos do paciente (pacote 11 — ver docs/decisoes.md),
 * no padrão da aba "Termos e direitos" da web e no padrão visual do
 * site (globals.css: `.panel`, `.section-title` 15px,
 * `.section-subtitle` 11px, escala 11/12/13px, `mb-5` entre blocos),
 * adaptado à escala maior do aplicativo (tema.ts): painéis brancos
 * com borda suave separados por 20px, título de seção em destaque e
 * subtítulo discreto logo abaixo.
 *
 * Hierarquia (revenue-centric-design): informar num relance e uma
 * ação principal por painel — dados primeiro (só leitura, a ficha é
 * da nutricionista), trocar senha com a ação primária do painel,
 * termo aceito com leitura/compartilhamento, pedidos de exclusão e
 * resgate ao admin/encarregado (AxiosLab) pelo suporte e sair por
 * último, discreto. Resposta imediata ao toque (apple-design) nos
 * botões da base e confirmações nativas interruptíveis; nenhum
 * controle morto: erro tem tentar de novo, pedido que não abre o
 * e-mail mostra o endereço do suporte.
 *
 * Atendimento pausado não bloqueia esta tela — conta, senha e
 * direitos são do paciente, como o diário e as metas.
 */

function Painel({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  return (
    <View style={estilos.painel}>
      <Text style={estilos.secaoTitulo}>{titulo}</Text>
      <Text style={estilos.secaoSubtitulo}>{subtitulo}</Text>
      {children}
    </View>
  );
}

export function TelaConta({ aoVoltar }: { aoVoltar: () => void }) {
  const { sair, tokenValido } = useAutenticacao();
  const [conta, setConta] = useState<PacienteAppContaResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [termoAberto, setTermoAberto] = useState(false);
  const [erroPedido, setErroPedido] = useState<string | null>(null);
  const [saindo, setSaindo] = useState(false);

  // Troca de senha (senha atual obrigatória; a API revoga as outras
  // sessões e mantém este aparelho conectado).
  const [senhaAtual, setSenhaAtual] = useState("");
  const [senhaNova, setSenhaNova] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [errosSenha, setErrosSenha] = useState<{
    senhaAtual?: string;
    senhaNova?: string;
    confirmacao?: string;
  }>({});
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [sucessoSenha, setSucessoSenha] = useState<string | null>(null);
  const [salvandoSenha, setSalvandoSenha] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const token = await tokenValido();
      if (!token) throw new Error(textosConta.sessaoExpirou);
      setConta(await apiConta(token));
    } catch (falha) {
      setErro(
        ehSessaoExpirada(falha)
          ? textosConta.sessaoExpirou
          : mensagemAmigavel(falha, textosConta.erroCarregar),
      );
    } finally {
      setCarregando(false);
    }
  }, [tokenValido]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      if (ativo) await carregar();
    })();
    return () => {
      ativo = false;
    };
  }, [carregar]);

  async function aoSalvarSenha() {
    const validacao = validarTrocaSenha(senhaAtual, senhaNova, confirmacao);
    setErrosSenha(validacao);
    setErroSenha(null);
    setSucessoSenha(null);
    if (validacao.senhaAtual || validacao.senhaNova || validacao.confirmacao) {
      return;
    }
    setSalvandoSenha(true);
    try {
      const token = await tokenValido();
      if (!token) throw new Error(textosConta.sessaoExpirou);
      await apiTrocarSenha(token, senhaAtual, senhaNova);
      setSenhaAtual("");
      setSenhaNova("");
      setConfirmacao("");
      setSucessoSenha(textosConta.senha.sucesso);
    } catch (falha) {
      if (falha instanceof ErroApi && falha.codigo === "SENHA_ATUAL_INVALIDA") {
        setErrosSenha({ senhaAtual: textosConta.senha.atualInvalida });
      } else {
        setErroSenha(
          ehSessaoExpirada(falha)
            ? textosConta.sessaoExpirou
            : mensagemAmigavel(falha, textosConta.senha.erro),
        );
      }
    } finally {
      setSalvandoSenha(false);
    }
  }

  function confirmarPedido(tipo: TipoPedidoConta) {
    if (!conta) return;
    setErroPedido(null);
    Alert.alert(
      tipo === "exclusao"
        ? textosConta.pedidos.confirmarExclusaoTitulo
        : textosConta.pedidos.confirmarResgateTitulo,
      textosConta.pedidos.confirmarDescricao(conta.atendimento.suporteEmail),
      [
        { text: textosConta.pedidos.cancelar, style: "cancel" },
        {
          text: textosConta.pedidos.confirmarBotao,
          onPress: () => void abrirPedido(tipo),
        },
      ],
    );
  }

  async function abrirPedido(tipo: TipoPedidoConta) {
    if (!conta) return;
    try {
      await Linking.openURL(linkPedidoLgpd(tipo, conta));
    } catch {
      // Sem aplicativo de e-mail: o caminho continua visível, com o
      // endereço do suporte/encarregado para escrever direto.
      setErroPedido(
        `${textosConta.pedidos.erroAbrirEmail} ${conta.atendimento.suporteEmail}`,
      );
    }
  }

  function confirmarSair() {
    Alert.alert(
      textosConta.sair.confirmarTitulo,
      textosConta.sair.confirmarDescricao,
      [
        { text: textosConta.sair.cancelar, style: "cancel" },
        {
          text: textosConta.sair.confirmarBotao,
          style: "destructive",
          onPress: () => void aoSair(),
        },
      ],
    );
  }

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
      <Pressable
        accessibilityRole="button"
        onPress={aoVoltar}
        style={({ pressed }) => [
          estilos.voltar,
          pressed && estilos.pressionado,
        ]}
      >
        <Text style={estilos.voltarTexto}>‹ {textosConta.voltar}</Text>
      </Pressable>
      <Text style={estilos.titulo}>{textosConta.titulo}</Text>
      <Text style={estilos.descricao}>{textosConta.subtitulo}</Text>

      {carregando ? (
        <View style={estilos.carregando}>
          <ActivityIndicator color={tema.cores.primaria} size="large" />
          <Text style={estilos.carregandoTexto}>{textosConta.carregando}</Text>
        </View>
      ) : erro || !conta ? (
        <>
          <AvisoErro mensagem={erro ?? textosConta.erroCarregar} />
          <BotaoSecundario
            titulo={textosConta.tentarDeNovo}
            aoPressionar={() => {
              setCarregando(true);
              setErro(null);
              void carregar();
            }}
          />
        </>
      ) : (
        <>
          <Painel
            titulo={textosConta.dados.titulo}
            subtitulo={textosConta.dados.subtitulo}
          >
            {linhasDadosConta(
              conta,
              nomeComPrefixo(
                conta.nutricionista.nome,
                conta.nutricionista.prefixoNome,
              ),
            ).map((linha) => (
              <View key={linha.rotulo} style={estilos.linhaDado}>
                <Text style={estilos.dadoRotulo}>{linha.rotulo}</Text>
                <Text style={estilos.dadoValor}>{linha.valor}</Text>
              </View>
            ))}
            <Text style={estilos.nota}>{textosConta.dados.correcao}</Text>
          </Painel>

          <Painel
            titulo={textosConta.senha.titulo}
            subtitulo={textosConta.senha.subtitulo}
          >
            {erroSenha ? <AvisoErro mensagem={erroSenha} /> : null}
            {sucessoSenha ? (
              <View accessibilityRole="alert" style={estilos.avisoSucesso}>
                <Text style={estilos.avisoSucessoTexto}>{sucessoSenha}</Text>
              </View>
            ) : null}
            <CampoTexto
              rotulo={textosConta.senha.rotuloAtual}
              erro={errosSenha.senhaAtual}
              senha
              value={senhaAtual}
              onChangeText={setSenhaAtual}
              autoCapitalize="none"
              autoComplete="password"
              autoCorrect={false}
              placeholder="Sua senha atual"
            />
            <CampoTexto
              rotulo={textosConta.senha.rotuloNova}
              erro={errosSenha.senhaNova}
              senha
              value={senhaNova}
              onChangeText={setSenhaNova}
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              placeholder="Nova senha"
            />
            <Text style={estilos.nota}>{textosConta.senha.descricaoNova}</Text>
            <CampoTexto
              rotulo={textosConta.senha.rotuloConfirmacao}
              erro={errosSenha.confirmacao}
              senha
              value={confirmacao}
              onChangeText={setConfirmacao}
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              placeholder="Repita a nova senha"
              returnKeyType="done"
              onSubmitEditing={() => void aoSalvarSenha()}
            />
            <BotaoPrimario
              titulo={
                salvandoSenha
                  ? textosConta.senha.salvando
                  : textosConta.senha.botao
              }
              desabilitado={salvandoSenha}
              aoPressionar={() => void aoSalvarSenha()}
            />
          </Painel>

          <Painel
            titulo={textosConta.termos.titulo}
            subtitulo={textosConta.termos.subtitulo}
          >
            <Text style={estilos.termoTitulo}>{TERMO_TITULO}</Text>
            <Text style={estilos.nota}>
              {conta.termos.aceite
                ? textosConta.termos.aceite(
                    conta.termos.aceite.versaoTermo,
                    formatarDataHora(conta.termos.aceite.aceitoEm),
                  )
                : textosConta.termos.semAceite}
            </Text>
            {conta.termos.consentimentoPendente ? (
              <Text style={estilos.nota}>{textosConta.termos.pendente}</Text>
            ) : null}
            {termoAberto ? (
              <View style={estilos.termoTexto}>
                {TERMO_SECOES.map((secao) => (
                  <View key={secao.titulo} style={estilos.termoSecao}>
                    <Text style={estilos.termoSecaoTitulo}>{secao.titulo}</Text>
                    {secao.paragrafos.map((paragrafo) => (
                      <Text key={paragrafo} style={estilos.termoParagrafo}>
                        {paragrafo}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            ) : null}
            <BotaoSecundario
              titulo={
                termoAberto
                  ? textosConta.termos.fecharTermo
                  : textosConta.termos.lerTermo
              }
              aoPressionar={() => setTermoAberto((aberto) => !aberto)}
            />
            <BotaoSecundario
              titulo={textosConta.termos.compartilharTermo}
              aoPressionar={() =>
                void Share.share({
                  title: textosConta.termos.compartilharTitulo,
                  message: [
                    textoTermo(),
                    "",
                    conta.termos.aceite
                      ? textosConta.termos.aceite(
                          conta.termos.aceite.versaoTermo,
                          formatarDataHora(conta.termos.aceite.aceitoEm),
                        )
                      : textosConta.termos.semAceite,
                  ].join("\n"),
                }).catch(() => undefined)
              }
            />
          </Painel>

          <Painel
            titulo={textosConta.pedidos.titulo}
            subtitulo={textosConta.pedidos.descricao(conta.paciente.email)}
          >
            {erroPedido ? <AvisoErro mensagem={erroPedido} /> : null}
            <Text style={estilos.pedidoTitulo}>
              {textosConta.pedidos.resgateTitulo}
            </Text>
            <Text style={estilos.nota}>
              {textosConta.pedidos.resgateDescricao}
            </Text>
            <BotaoSecundario
              titulo={textosConta.pedidos.resgateBotao}
              aoPressionar={() => confirmarPedido("exportacao")}
            />
            <Text style={[estilos.pedidoTitulo, estilos.pedidoEspaco]}>
              {textosConta.pedidos.exclusaoTitulo}
            </Text>
            <Text style={estilos.nota}>
              {textosConta.pedidos.exclusaoDescricao}
            </Text>
            <BotaoSecundario
              titulo={textosConta.pedidos.exclusaoBotao}
              aoPressionar={() => confirmarPedido("exclusao")}
            />
            <Text style={[estilos.nota, estilos.pedidoEspaco]}>
              {textosConta.pedidos.encarregado}{" "}
              {conta.atendimento.suporteEmail}.
            </Text>
          </Painel>

          <Painel
            titulo={textosConta.sair.titulo}
            subtitulo={textosConta.sair.descricao}
          >
            <BotaoSecundario
              titulo={saindo ? textosConta.sair.saindo : textosConta.sair.botao}
              desabilitado={saindo}
              aoPressionar={confirmarSair}
            />
          </Painel>
        </>
      )}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  voltar: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start",
    marginBottom: tema.espacamentos.pequeno,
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
  carregando: {
    alignItems: "center",
    gap: tema.espacamentos.medio,
    paddingVertical: tema.espacamentos.extraGrande,
  },
  carregandoTexto: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    textAlign: "center",
  },
  // `.panel` do site + `mb-5` (20px) entre blocos.
  painel: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: 20,
  },
  // `.section-title`/`.section-subtitle` na escala do aplicativo.
  secaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  secaoSubtitulo: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
    marginTop: 5,
    marginBottom: tema.espacamentos.medio,
  },
  linhaDado: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: tema.espacamentos.medio,
    paddingVertical: tema.espacamentos.pequeno,
    borderBottomWidth: 1,
    borderBottomColor: tema.cores.borda,
  },
  dadoRotulo: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  dadoValor: {
    flex: 1,
    textAlign: "right",
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  nota: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
    marginTop: tema.espacamentos.pequeno,
  },
  avisoSucesso: {
    backgroundColor: tema.cores.fundo,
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
  termoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  termoTexto: {
    backgroundColor: tema.cores.fundo,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    padding: tema.espacamentos.medio,
    marginTop: tema.espacamentos.medio,
  },
  termoSecao: { marginBottom: tema.espacamentos.medio },
  termoSecaoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
    marginBottom: 4,
  },
  termoParagrafo: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    marginBottom: tema.espacamentos.pequeno,
  },
  pedidoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  pedidoEspaco: { marginTop: tema.espacamentos.medio },
});
