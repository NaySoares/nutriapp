import {
  nomeComPrefixo,
  type PacienteAppPerfilResponse,
} from "@salgaapp/shared";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useAutenticacao } from "../autenticacao";
import {
  BotaoPrimario,
  BotaoSecundario,
  CartaoAviso,
  Marca,
  Tela,
} from "../componentes/base";
import { tema } from "../tema";
import { primeiroNome, textosAcesso, textosInicio } from "../textos";
import { MetasDoDia } from "./metas";

/**
 * Início do paciente já dentro do aplicativo: saudação, vínculo com a
 * nutricionista e o que o aplicativo reúne (diário, metas, consultas
 * — pacotes seguintes). Com o atendimento pausado, o aviso acolhedor
 * aparece no topo, sem motivo financeiro e sem botão morto de marcar
 * consulta/mensagem: essas ações ainda não existem e, na pausa, não
 * são oferecidas.
 */
export function TelaInicioLogado({
  perfil,
  aoAbrirDiario,
}: {
  perfil: PacienteAppPerfilResponse;
  aoAbrirDiario: () => void;
}) {
  const { sair } = useAutenticacao();
  const [saindo, setSaindo] = useState(false);
  const pausado = perfil.atendimento.estado === "pausado";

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
        {textosInicio.descricao}
      </Text>

      {pausado ? (
        <CartaoAviso
          titulo={textosAcesso.pausado.titulo}
          descricao={textosAcesso.pausado.descricao}
        />
      ) : null}

      <BotaoPrimario
        aoPressionar={aoAbrirDiario}
        titulo={textosInicio.botaoDiario}
      />
      <View style={estilos.espaco} />
      {/* Metas do dia (pacote 6): continuam também na pausa. */}
      <MetasDoDia />

      <View style={estilos.lista}>
        {textosInicio.itens.map((item, indice) =>
          indice === 0 ? (
            // O diário já existe (pacote 5): o cartão abre a tela —
            // inclusive com o atendimento pausado, que não bloqueia
            // o diário. Metas e consultas seguem informativos até os
            // pacotes delas, sem fingir botão.
            <Pressable
              accessibilityRole="button"
              key={item.titulo}
              onPress={aoAbrirDiario}
              style={({ pressed }) => [
                estilos.cartao,
                pressed && estilos.cartaoPressionado,
              ]}
            >
              <View style={estilos.ponto} />
              <View style={estilos.cartaoTexto}>
                <Text style={estilos.cartaoTitulo}>{item.titulo}</Text>
                <Text style={estilos.cartaoDescricao}>{item.descricao}</Text>
              </View>
              <Text style={estilos.setaCartao}>›</Text>
            </Pressable>
          ) : (
            <View key={item.titulo} style={estilos.cartao}>
              <View style={estilos.ponto} />
              <View style={estilos.cartaoTexto}>
                <Text style={estilos.cartaoTitulo}>{item.titulo}</Text>
                <Text style={estilos.cartaoDescricao}>{item.descricao}</Text>
              </View>
            </View>
          ),
        )}
      </View>

      <Text style={estilos.rodape}>{textosInicio.rodape}</Text>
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
  espaco: { height: tema.espacamentos.grande },
  lista: {
    gap: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.grande,
  },
  cartaoPressionado: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  setaCartao: {
    color: tema.cores.primaria,
    fontSize: 26,
    fontWeight: "700",
    alignSelf: "center",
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
  cartaoTexto: { flex: 1 },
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
    marginBottom: tema.espacamentos.medio,
  },
  suporteEmail: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: tema.espacamentos.pequeno,
  },
});
