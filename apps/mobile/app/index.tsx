import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAutenticacao } from "../src/autenticacao";
import { decidirTela } from "../src/fluxo";
import { TelaConsentimento, TelaLogin, TelaTrocarSenha } from "../src/telas/acesso";
import { TelaDiario } from "../src/telas/diario";
import { TelaSaude } from "../src/telas/saude";
import { TelaMensagens } from "../src/telas/mensagens";
import { TelaAtendimentoEncerrado, TelaInicioLogado } from "../src/telas/inicio";
import { tema } from "../src/tema";
import { textosAcesso } from "../src/textos";

/**
 * Porta de entrada do aplicativo do paciente: login, primeiro acesso
 * (troca da senha temporária + consentimento LGPD), aviso de
 * atendimento encerrado e início logado — conforme o estado da
 * sessão e do vínculo (ver src/fluxo.ts).
 */
export default function TelaRaiz() {
  const { estado } = useAutenticacao();
  const tela = decidirTela(estado);
  const [diarioAberto, setDiarioAberto] = useState(false);
  const [saudeAberta, setSaudeAberta] = useState(false);
  const [mensagensAbertas, setMensagensAbertas] = useState(false);

  if (tela === "carregando") {
    return (
      <SafeAreaView style={estilos.tela}>
        <View style={estilos.carregando}>
          <Text style={estilos.marca}>SalgaApp</Text>
          <ActivityIndicator color={tema.cores.primaria} size="large" />
          <Text style={estilos.carregandoTexto}>{textosAcesso.carregando}</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (tela === "login" || estado.tipo !== "logado") {
    return <TelaLogin />;
  }
  if (tela === "encerrado") {
    return <TelaAtendimentoEncerrado perfil={estado.perfil} />;
  }
  if (tela === "trocar-senha") {
    return <TelaTrocarSenha />;
  }
  if (tela === "consentimento") {
    return (
      <TelaConsentimento
        versaoTermoAtual={estado.perfil.pendencias.versaoTermoAtual}
      />
    );
  }
  if (diarioAberto) {
    return (
      <TelaDiario
        aoVoltar={() => setDiarioAberto(false)}
        perfil={estado.perfil}
      />
    );
  }
  if (saudeAberta) {
    return <TelaSaude aoVoltar={() => setSaudeAberta(false)} />;
  }
  if (mensagensAbertas) {
    return (
      <TelaMensagens
        aoVoltar={() => setMensagensAbertas(false)}
        perfil={estado.perfil}
      />
    );
  }
  return (
    <TelaInicioLogado
      aoAbrirDiario={() => setDiarioAberto(true)}
      aoAbrirSaude={() => setSaudeAberta(true)}
      aoAbrirMensagens={() => setMensagensAbertas(true)}
      perfil={estado.perfil}
    />
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: tema.cores.fundo },
  carregando: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: tema.espacamentos.medio,
    paddingHorizontal: tema.espacamentos.grande,
  },
  marca: {
    color: tema.cores.primaria,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  carregandoTexto: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    textAlign: "center",
  },
});
