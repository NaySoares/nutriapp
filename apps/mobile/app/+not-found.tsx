import { Link, Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { tema } from "../src/tema";

/** Tela para endereço que não existe (link antigo, erro de digitação). */
export default function TelaNaoEncontrada() {
  return (
    <>
      <Stack.Screen options={{ title: "Página não encontrada" }} />
      <View style={estilos.tela}>
        <Text style={estilos.titulo}>Ops, não encontramos esta página</Text>
        <Text style={estilos.descricao}>
          O endereço pode ter mudado. Volte para o início e continue por lá.
        </Text>
        <Link href="/" style={estilos.link}>
          Voltar para o início
        </Link>
      </View>
    </>
  );
}

const estilos = StyleSheet.create({
  tela: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: tema.espacamentos.medio,
    backgroundColor: tema.cores.fundo,
    padding: tema.espacamentos.grande,
  },
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    textAlign: "center",
  },
  descricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    textAlign: "center",
  },
  link: {
    color: tema.cores.primaria,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
});
