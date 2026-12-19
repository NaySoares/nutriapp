import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { tema } from "../src/tema";
import { textosInicio } from "../src/textos";

/**
 * Tela inicial do aplicativo do paciente: apresenta o SalgaApp e o que ele
 * reúne para o paciente. As áreas de verdade (diário, metas, consultas)
 * entram nas próximas etapas, sobre esta base.
 */
export default function TelaInicio() {
  return (
    <SafeAreaView style={estilos.tela}>
      <ScrollView contentContainerStyle={estilos.conteudo}>
        <Text style={estilos.marca}>{textosInicio.marca}</Text>
        <Text style={estilos.titulo}>{textosInicio.titulo}</Text>
        <Text style={estilos.descricao}>{textosInicio.descricao}</Text>

        <View style={estilos.lista}>
          {textosInicio.itens.map((item) => (
            <View key={item.titulo} style={estilos.cartao}>
              <View style={estilos.ponto} />
              <View style={estilos.cartaoTexto}>
                <Text style={estilos.cartaoTitulo}>{item.titulo}</Text>
                <Text style={estilos.cartaoDescricao}>{item.descricao}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={estilos.rodape}>{textosInicio.rodape}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  tela: {
    flex: 1,
    backgroundColor: tema.cores.fundo,
  },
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
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.titulo,
    fontWeight: "700",
    lineHeight: 34,
    marginBottom: tema.espacamentos.pequeno,
  },
  descricao: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 22,
    marginBottom: tema.espacamentos.grande,
  },
  lista: {
    gap: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.grande,
  },
  cartao: {
    flexDirection: "row",
    gap: tema.espacamentos.medio,
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
  },
  ponto: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: tema.cores.primaria,
    marginTop: 6,
  },
  cartaoTexto: {
    flex: 1,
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
  rodape: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    textAlign: "center",
  },
});
