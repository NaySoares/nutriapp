import { useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { tema } from "../tema";
import { textosAcesso } from "../textos";

/**
 * Peças visuais das telas de acesso, no padrão do SalgaApp (verde
 * #287653 sobre fundo claro #f6f8f5, cartões brancos com borda suave)
 * e com resposta imediata ao toque: o botão reage ao pressionar, não
 * só ao soltar. Nenhum controle fica morto — desabilitado sempre tem
 * motivo visível (enviando, ou validação apontada no campo).
 */

export function Tela({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={estilos.tela}>
      <KeyboardAvoidingView
        style={estilos.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={estilos.conteudo}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Marca() {
  return <Text style={estilos.marca}>SalgaApp</Text>;
}

export function BotaoPrimario({
  titulo,
  aoPressionar,
  desabilitado = false,
}: {
  titulo: string;
  aoPressionar: () => void;
  desabilitado?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: desabilitado }}
      disabled={desabilitado}
      onPress={aoPressionar}
      style={({ pressed }) => [
        estilos.botaoPrimario,
        pressed && !desabilitado && estilos.botaoPressionado,
        desabilitado && estilos.botaoDesabilitado,
      ]}
    >
      <Text style={estilos.botaoPrimarioTexto}>{titulo}</Text>
    </Pressable>
  );
}

export function BotaoSecundario({
  titulo,
  aoPressionar,
  desabilitado = false,
}: {
  titulo: string;
  aoPressionar: () => void;
  desabilitado?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: desabilitado }}
      disabled={desabilitado}
      onPress={aoPressionar}
      style={({ pressed }) => [
        estilos.botaoSecundario,
        pressed && !desabilitado && estilos.botaoPressionado,
        desabilitado && estilos.botaoDesabilitado,
      ]}
    >
      <Text style={estilos.botaoSecundarioTexto}>{titulo}</Text>
    </Pressable>
  );
}

export function CampoTexto({
  rotulo,
  erro,
  senha = false,
  ...props
}: TextInputProps & { rotulo: string; erro?: string | null; senha?: boolean }) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <View style={estilos.campoBloco}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <View style={[estilos.campoLinha, erro ? estilos.campoComErro : null]}>
        <TextInput
          {...props}
          accessibilityLabel={rotulo}
          secureTextEntry={senha && !mostrar}
          placeholderTextColor={tema.cores.textoSuave}
          style={estilos.campo}
        />
        {senha ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              mostrar
                ? textosAcesso.login.ocultarSenha
                : textosAcesso.login.mostrarSenha
            }
            onPress={() => setMostrar((valor) => !valor)}
            style={({ pressed }) => [
              estilos.mostrarSenha,
              pressed && estilos.botaoPressionado,
            ]}
          >
            <Text style={estilos.mostrarSenhaTexto}>
              {mostrar
                ? textosAcesso.login.ocultarSenha
                : textosAcesso.login.mostrarSenha}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {erro ? <Text style={estilos.erroCampo}>{erro}</Text> : null}
    </View>
  );
}

export function AvisoErro({ mensagem }: { mensagem: string }) {
  return (
    <View accessibilityRole="alert" style={estilos.avisoErro}>
      <Text style={estilos.avisoErroTexto}>{mensagem}</Text>
    </View>
  );
}

export function CartaoAviso({
  titulo,
  descricao,
}: {
  titulo: string;
  descricao: string;
}) {
  return (
    <View style={estilos.cartaoAviso}>
      <Text style={estilos.cartaoAvisoTitulo}>{titulo}</Text>
      <Text style={estilos.cartaoAvisoDescricao}>{descricao}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  flex: { flex: 1 },
  tela: { flex: 1, backgroundColor: tema.cores.fundo },
  conteudo: {
    paddingHorizontal: tema.espacamentos.grande,
    paddingTop: tema.espacamentos.extraGrande,
    paddingBottom: tema.espacamentos.grande,
  },
  marca: {
    color: tema.cores.primaria,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginBottom: tema.espacamentos.medio,
  },
  botaoPrimario: {
    backgroundColor: tema.cores.primaria,
    borderRadius: tema.raios.botao,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.medio,
    marginTop: tema.espacamentos.medio,
  },
  botaoPrimarioTexto: {
    color: tema.cores.sobrePrimaria,
    fontSize: tema.tipografia.corpo,
    fontWeight: "700",
  },
  botaoSecundario: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.medio,
    marginTop: tema.espacamentos.pequeno,
  },
  botaoSecundarioTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  botaoPressionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  botaoDesabilitado: { opacity: 0.55 },
  campoBloco: { marginBottom: tema.espacamentos.medio },
  rotulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginBottom: 6,
  },
  campoLinha: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.botao,
    paddingHorizontal: tema.espacamentos.medio,
    minHeight: 52,
  },
  campoComErro: { borderColor: tema.cores.erro },
  campo: {
    flex: 1,
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    paddingVertical: tema.espacamentos.medio,
  },
  mostrarSenha: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  mostrarSenhaTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  erroCampo: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.legenda,
    marginTop: 6,
  },
  avisoErro: {
    backgroundColor: tema.cores.erroFundo,
    borderRadius: tema.raios.botao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.medio,
  },
  avisoErroTexto: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
  },
  cartaoAviso: {
    backgroundColor: tema.cores.avisoFundo,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.grande,
  },
  cartaoAvisoTitulo: {
    color: tema.cores.avisoTexto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: 6,
  },
  cartaoAvisoDescricao: {
    color: tema.cores.avisoTexto,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
  },
});
