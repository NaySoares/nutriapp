import { TERMO_SECOES, TERMO_TITULO } from "@salgaapp/shared";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { apiConsentir, apiTrocarSenha, ErroApi } from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
  Marca,
  Tela,
} from "../componentes/base";
import { tema } from "../tema";
import { textosAcesso } from "../textos";
import { validarLogin, validarTrocaSenha } from "../validacao";

/**
 * Telas de acesso: login acolhedor, troca obrigatória da senha
 * temporária no primeiro acesso e consentimento LGPD com o texto
 * vigente do shared (o mesmo da web). Erros são claros e não revelam
 * se a conta existe; nenhum controle fica morto.
 */

function TituloDescricao({
  titulo,
  descricao,
}: {
  titulo: string;
  descricao: string;
}) {
  return (
    <>
      <Marca />
      <Text style={estilos.titulo}>{titulo}</Text>
      <Text style={estilos.descricao}>{descricao}</Text>
    </>
  );
}

export function TelaLogin() {
  const { entrar } = useAutenticacao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoEntrar() {
    const validacao = validarLogin(email, senha);
    setErros(validacao);
    setErroGeral(null);
    if (validacao.email || validacao.senha) return;
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (erro) {
      setErroGeral(
        erro instanceof ErroApi
          ? erro.message
          : textosAcesso.login.erroGenerico,
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela>
      <TituloDescricao
        titulo={textosAcesso.login.titulo}
        descricao={textosAcesso.login.descricao}
      />
      {erroGeral ? <AvisoErro mensagem={erroGeral} /> : null}
      <CampoTexto
        rotulo={textosAcesso.login.rotuloEmail}
        erro={erros.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="voce@exemplo.com"
        returnKeyType="next"
      />
      <CampoTexto
        rotulo={textosAcesso.login.rotuloSenha}
        erro={erros.senha}
        senha
        value={senha}
        onChangeText={setSenha}
        autoCapitalize="none"
        autoComplete="password"
        autoCorrect={false}
        placeholder="Sua senha"
        returnKeyType="done"
        onSubmitEditing={() => void aoEntrar()}
      />
      <BotaoPrimario
        titulo={
          enviando ? textosAcesso.login.entrando : textosAcesso.login.botaoEntrar
        }
        desabilitado={enviando}
        aoPressionar={() => void aoEntrar()}
      />
    </Tela>
  );
}

export function TelaTrocarSenha() {
  const { accessToken, recarregarPerfil, sair } = useAutenticacao();
  const [senhaAtual, setSenhaAtual] = useState("");
  const [senhaNova, setSenhaNova] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<{
    senhaAtual?: string;
    senhaNova?: string;
    confirmacao?: string;
  }>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoSalvar() {
    const validacao = validarTrocaSenha(senhaAtual, senhaNova, confirmacao);
    setErros(validacao);
    setErroGeral(null);
    if (validacao.senhaAtual || validacao.senhaNova || validacao.confirmacao) {
      return;
    }
    const token = accessToken();
    if (!token) {
      await sair();
      return;
    }
    setEnviando(true);
    try {
      await apiTrocarSenha(token, senhaAtual, senhaNova);
      await recarregarPerfil();
    } catch (erro) {
      if (erro instanceof ErroApi && erro.codigo === "SENHA_ATUAL_INVALIDA") {
        setErros({ senhaAtual: textosAcesso.trocarSenha.atualInvalida });
      } else {
        setErroGeral(
          erro instanceof ErroApi
            ? erro.message
            : textosAcesso.login.erroGenerico,
        );
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela>
      <TituloDescricao
        titulo={textosAcesso.trocarSenha.titulo}
        descricao={textosAcesso.trocarSenha.descricao}
      />
      {erroGeral ? <AvisoErro mensagem={erroGeral} /> : null}
      <CampoTexto
        rotulo={textosAcesso.trocarSenha.rotuloAtual}
        erro={erros.senhaAtual}
        senha
        value={senhaAtual}
        onChangeText={setSenhaAtual}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Senha temporária"
      />
      <CampoTexto
        rotulo={textosAcesso.trocarSenha.rotuloNova}
        erro={erros.senhaNova}
        senha
        value={senhaNova}
        onChangeText={setSenhaNova}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Nova senha"
      />
      <CampoTexto
        rotulo={textosAcesso.trocarSenha.rotuloConfirmacao}
        erro={erros.confirmacao}
        senha
        value={confirmacao}
        onChangeText={setConfirmacao}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Repita a nova senha"
        returnKeyType="done"
        onSubmitEditing={() => void aoSalvar()}
      />
      <BotaoPrimario
        titulo={
          enviando
            ? textosAcesso.trocarSenha.salvando
            : textosAcesso.trocarSenha.botao
        }
        desabilitado={enviando}
        aoPressionar={() => void aoSalvar()}
      />
      <BotaoSecundario
        titulo={textosAcesso.inicio.botaoSair}
        desabilitado={enviando}
        aoPressionar={() => void sair()}
      />
    </Tela>
  );
}

export function TelaConsentimento({
  versaoTermoAtual,
}: {
  versaoTermoAtual: string;
}) {
  const { accessToken, recarregarPerfil, sair } = useAutenticacao();
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoAceitar() {
    const token = accessToken();
    if (!token) {
      await sair();
      return;
    }
    setErroGeral(null);
    setEnviando(true);
    try {
      await apiConsentir(token, versaoTermoAtual);
      await recarregarPerfil();
    } catch (erro) {
      // Termo atualizado entre abrir e aceitar: recarrega o perfil
      // para mostrar a versão nova, sem prender a pessoa aqui.
      if (erro instanceof ErroApi && erro.codigo === "TERMO_ATUALIZADO") {
        await recarregarPerfil().catch(() => undefined);
      }
      setErroGeral(
        erro instanceof ErroApi
          ? erro.message
          : textosAcesso.login.erroGenerico,
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela>
      <TituloDescricao
        titulo={textosAcesso.consentimento.titulo}
        descricao={textosAcesso.consentimento.descricao}
      />
      {erroGeral ? <AvisoErro mensagem={erroGeral} /> : null}
      <View style={estilos.termo}>
        <Text style={estilos.termoTitulo}>
          {TERMO_TITULO} — versão {versaoTermoAtual}
        </Text>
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
      <BotaoPrimario
        titulo={
          enviando
            ? textosAcesso.consentimento.aceitando
            : textosAcesso.consentimento.botaoAceitar
        }
        desabilitado={enviando}
        aoPressionar={() => void aoAceitar()}
      />
      <BotaoSecundario
        titulo={textosAcesso.consentimento.botaoSair}
        desabilitado={enviando}
        aoPressionar={() => void sair()}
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
  termo: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
  },
  termoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: tema.espacamentos.medio,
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
});
