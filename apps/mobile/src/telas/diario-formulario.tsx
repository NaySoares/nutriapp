import {
  CATEGORIAS_DIARIO,
  CATEGORIA_DIARIO_LABELS,
  ORIGEM_ITEM_DIARIO_LABELS,
  type AlimentoBuscaDiario,
  type AtalhosPlanoDiarioResponse,
  type CategoriaDiario,
  type RegistroDiario,
  type RegistroDiarioInput,
} from "@salgaapp/shared";
import { useEffect, useRef, useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  apiDiarioAtalhosPlano,
  apiDiarioBuscarAlimentos,
  ehSessaoExpirada,
  fonteFotoDiario,
  mensagemAmigavel,
  type ArquivoFotoEscolhido,
} from "../api";
import { useAutenticacao } from "../autenticacao";
import {
  AvisoErro,
  BotaoPrimario,
  BotaoSecundario,
  CampoTexto,
} from "../componentes/base";
import {
  categoriaPorHora,
  formatarNumero,
  hojeISO,
  horarioAgora,
  parseQuantidade,
  validarArquivoFoto,
} from "../diario";
import {
  kcalDoRascunho,
  medidasDoRascunho,
  montarItemInput,
  porcaoTextoDoRascunho,
  rascunhoDaBusca,
  rascunhoDoPlano,
  rascunhoExistente,
  rascunhoLivre,
  type ItemRascunho,
  type MedidaOpcao,
} from "../diario-rascunho";
import { tema } from "../tema";
import { textosDiario } from "../textos";

/**
 * Formulário de registro do diário (pacote 5): refeição, horário,
 * itens (atalhos do plano, busca livre na base ou anotação livre),
 * porção em medida caseira ou gramas, observação e sintomas.
 *
 * Hierarquia simples (revenue-centric-design + apple-design): uma
 * ação principal (salvar), itens como lista escaneável com a porção
 * e a energia estimada, toque com resposta imediata e validação no
 * campo antes de qualquer carregamento — nenhum controle morto.
 * Foto opcional da refeição (fechamento de 2026-12-19): escolher do
 * aparelho (JPEG/PNG até 5 MB), prévia antes de salvar, trocar ou
 * remover — o envio acontece junto do salvar, depois do registro.
 */

export type FotoFormularioDiario = {
  /** Foto nova escolhida no aparelho, ou null sem troca. */
  arquivo: ArquivoFotoEscolhido | null;
  /** Remover a foto que o registro já tem. */
  remover: boolean;
};

type AbaAdicionar = "plano" | "busca" | "livre";

export function FormularioDiario({
  data,
  registroInicial,
  aoFechar,
  aoSalvar,
}: {
  data: string;
  registroInicial: RegistroDiario | null;
  aoFechar: () => void;
  aoSalvar: (
    input: RegistroDiarioInput,
    foto: FotoFormularioDiario,
  ) => Promise<void>;
}) {
  const { accessToken, tokenValido } = useAutenticacao();
  const editando = registroInicial !== null;
  const [categoria, setCategoria] = useState<CategoriaDiario>(
    registroInicial?.categoria ?? categoriaPorHora(new Date().getHours()),
  );
  const [horario, setHorario] = useState(
    // Horário de agora só pré-preenche o registro de hoje.
    registroInicial?.horario ?? (data === hojeISO() ? horarioAgora() : ""),
  );
  const [itens, setItens] = useState<ItemRascunho[]>(() =>
    (registroInicial?.itens ?? []).map(rascunhoExistente),
  );
  const [observacao, setObservacao] = useState(
    registroInicial?.observacao ?? "",
  );
  const [sintomas, setSintomas] = useState(registroInicial?.sintomas ?? "");
  const [adicionando, setAdicionando] = useState(false);
  const [editandoQuantidade, setEditandoQuantidade] =
    useState<ItemRascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroHorario, setErroHorario] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [fotoEscolhida, setFotoEscolhida] =
    useState<ArquivoFotoEscolhido | null>(null);
  const [removerFoto, setRemoverFoto] = useState(false);
  const fotoAtualUrl =
    !fotoEscolhida && !removerFoto ? (registroInicial?.fotoUrl ?? null) : null;
  const tokenFoto = accessToken();

  async function escolherFoto() {
    setErro(null);
    const resultado = await DocumentPicker.getDocumentAsync({
      type: ["image/jpeg", "image/png"],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (resultado.canceled || !resultado.assets[0]) return;
    const escolhido = resultado.assets[0];
    const problema = validarArquivoFoto({
      nome: escolhido.name,
      mime: escolhido.mimeType ?? null,
      tamanhoBytes: escolhido.size ?? null,
    });
    if (problema) {
      setErro(problema);
      return;
    }
    setFotoEscolhida({
      uri: escolhido.uri,
      nome: escolhido.name,
      mime: escolhido.mimeType ?? "application/octet-stream",
    });
    setRemoverFoto(false);
  }

  async function salvar() {
    // Validação antes do loading: nada fica preso em "salvando".
    setErro(null);
    const horarioLimpo = horario.trim();
    if (horarioLimpo && !/^([01]\d|2[0-3]):[0-5]\d$/.test(horarioLimpo)) {
      setErroHorario(textosDiario.form.horarioInvalido);
      return;
    }
    setErroHorario(null);
    if (itens.length === 0) {
      setErro(textosDiario.form.semItens);
      return;
    }
    setSalvando(true);
    try {
      await aoSalvar(
        {
          data,
          categoria,
          horario: horarioLimpo || null,
          observacao: observacao.trim() || null,
          sintomas: sintomas.trim() || null,
          itens: itens.map(montarItemInput),
        },
        { arquivo: fotoEscolhida, remover: removerFoto },
      );
    } catch (falha) {
      setErro(
        ehSessaoExpirada(falha)
          ? textosDiario.sessaoExpirou
          : mensagemAmigavel(falha, textosDiario.erroCarregar),
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      animationType="slide"
      onRequestClose={aoFechar}
      presentationStyle="pageSheet"
      visible
    >
      <SafeAreaView style={estilos.modal}>
        <ScrollView
          contentContainerStyle={estilos.modalConteudo}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={estilos.titulo}>
            {editando
              ? textosDiario.form.tituloEditar
              : textosDiario.form.tituloNovo}
          </Text>

          <Text style={estilos.rotulo}>{textosDiario.form.refeicao}</Text>
          <View style={estilos.chips}>
            {CATEGORIAS_DIARIO.map((opcao) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: categoria === opcao }}
                key={opcao}
                onPress={() => setCategoria(opcao)}
                style={({ pressed }) => [
                  estilos.chip,
                  categoria === opcao && estilos.chipAtivo,
                  pressed && estilos.pressionado,
                ]}
              >
                <Text
                  style={[
                    estilos.chipTexto,
                    categoria === opcao && estilos.chipTextoAtivo,
                  ]}
                >
                  {CATEGORIA_DIARIO_LABELS[opcao]}
                </Text>
              </Pressable>
            ))}
          </View>

          <CampoTexto
            erro={erroHorario}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            onChangeText={setHorario}
            placeholder={textosDiario.form.horarioExemplo}
            rotulo={textosDiario.form.horario}
            value={horario}
          />

          <Text style={estilos.rotulo}>{textosDiario.form.itens}</Text>
          {itens.length === 0 ? (
            <Text style={estilos.ajuda}>{textosDiario.form.semItens}</Text>
          ) : (
            <View style={estilos.listaItens}>
              {itens.map((item) => {
                const kcal = kcalDoRascunho(item);
                return (
                  <View key={item.chave} style={estilos.item}>
                    <View style={estilos.itemTexto}>
                      <Text style={estilos.itemNome}>{item.nome}</Text>
                      <Text style={estilos.itemDetalhe}>
                        {[
                          porcaoTextoDoRascunho(item),
                          kcal !== null
                            ? `${formatarNumero(kcal, 0)} kcal`
                            : null,
                          ORIGEM_ITEM_DIARIO_LABELS[item.origem],
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`${textosDiario.quantidade.titulo}: ${item.nome}`}
                      accessibilityRole="button"
                      onPress={() => setEditandoQuantidade(item)}
                      style={({ pressed }) => [
                        estilos.acaoItem,
                        pressed && estilos.pressionado,
                      ]}
                    >
                      <Text style={estilos.acaoItemTexto}>
                        {textosDiario.quantidade.titulo}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={`${textosDiario.form.removerItem}: ${item.nome}`}
                      accessibilityRole="button"
                      onPress={() =>
                        setItens((atuais) =>
                          atuais.filter((atual) => atual.chave !== item.chave),
                        )
                      }
                      style={({ pressed }) => [
                        estilos.acaoItem,
                        pressed && estilos.pressionado,
                      ]}
                    >
                      <Text style={estilos.acaoRemoverTexto}>
                        {textosDiario.form.removerItem}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
          <BotaoSecundario
            aoPressionar={() => setAdicionando(true)}
            titulo={textosDiario.form.adicionarItem}
          />

          <View style={estilos.espaco} />
          <CampoTexto
            maxLength={1000}
            multiline
            onChangeText={setObservacao}
            placeholder={textosDiario.form.observacaoExemplo}
            rotulo={textosDiario.form.observacao}
            value={observacao}
          />
          <CampoTexto
            maxLength={1000}
            multiline
            onChangeText={setSintomas}
            placeholder={textosDiario.form.sintomasExemplo}
            rotulo={textosDiario.form.sintomas}
            value={sintomas}
          />

          <Text style={estilos.rotulo}>{textosDiario.form.foto}</Text>
          <Text style={estilos.ajuda}>{textosDiario.form.fotoDescricao}</Text>
          {fotoEscolhida ? (
            <Image
              accessibilityLabel={textosDiario.form.fotoAlt}
              resizeMode="cover"
              source={{ uri: fotoEscolhida.uri }}
              style={estilos.fotoPrevia}
            />
          ) : fotoAtualUrl && tokenFoto ? (
            <Image
              accessibilityLabel={textosDiario.form.fotoAlt}
              resizeMode="cover"
              source={fonteFotoDiario(fotoAtualUrl, tokenFoto)}
              style={estilos.fotoPrevia}
            />
          ) : null}
          <BotaoSecundario
            aoPressionar={() => void escolherFoto()}
            desabilitado={salvando}
            titulo={
              fotoEscolhida || fotoAtualUrl
                ? textosDiario.form.fotoTrocar
                : textosDiario.form.fotoEscolher
            }
          />
          {fotoEscolhida || fotoAtualUrl ? (
            <BotaoSecundario
              aoPressionar={() => {
                setFotoEscolhida(null);
                setRemoverFoto(Boolean(registroInicial?.fotoUrl));
              }}
              desabilitado={salvando}
              titulo={textosDiario.form.fotoRemover}
            />
          ) : null}
          <View style={estilos.espaco} />

          {erro ? <AvisoErro mensagem={erro} /> : null}
          <BotaoPrimario
            aoPressionar={() => void salvar()}
            desabilitado={salvando}
            titulo={
              salvando ? textosDiario.form.salvando : textosDiario.form.salvar
            }
          />
          <BotaoSecundario
            aoPressionar={aoFechar}
            desabilitado={salvando}
            titulo={textosDiario.cancelar}
          />
        </ScrollView>

        {adicionando ? (
          <AdicionarAlimento
            aoAdicionar={(item) => {
              setItens((atuais) => [...atuais, item]);
              setAdicionando(false);
              setErro(null);
            }}
            aoFechar={() => setAdicionando(false)}
            tokenValido={tokenValido}
          />
        ) : null}
        {editandoQuantidade ? (
          <EditorQuantidade
            aoConfirmar={(atualizado) => {
              setItens((atuais) =>
                atuais.map((atual) =>
                  atual.chave === atualizado.chave ? atualizado : atual,
                ),
              );
              setEditandoQuantidade(null);
            }}
            aoFechar={() => setEditandoQuantidade(null)}
            item={editandoQuantidade}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

function AdicionarAlimento({
  aoAdicionar,
  aoFechar,
  tokenValido,
}: {
  aoAdicionar: (item: ItemRascunho) => void;
  aoFechar: () => void;
  tokenValido: () => Promise<string | null>;
}) {
  const [aba, setAba] = useState<AbaAdicionar>("plano");
  const [atalhos, setAtalhos] = useState<AtalhosPlanoDiarioResponse | null>(
    null,
  );
  const [carregandoAtalhos, setCarregandoAtalhos] = useState(true);
  const [erroAtalhos, setErroAtalhos] = useState<string | null>(null);

  const [tentativaAtalhos, setTentativaAtalhos] = useState(0);
  useEffect(() => {
    let ativo = true;
    tokenValido()
      .then((token) => {
        if (!token) throw new Error(textosDiario.sessaoExpirou);
        return apiDiarioAtalhosPlano(token);
      })
      .then((resultado) => {
        if (ativo) setAtalhos(resultado);
      })
      .catch((falha: unknown) => {
        if (!ativo) return;
        setErroAtalhos(
          ehSessaoExpirada(falha)
            ? textosDiario.sessaoExpirou
            : mensagemAmigavel(falha, textosDiario.erroCarregar),
        );
      })
      .finally(() => {
        if (ativo) setCarregandoAtalhos(false);
      });
    return () => {
      ativo = false;
    };
  }, [tentativaAtalhos, tokenValido]);

  const abas: { id: AbaAdicionar; titulo: string }[] = [
    { id: "plano", titulo: textosDiario.adicionar.abaPlano },
    { id: "busca", titulo: textosDiario.adicionar.abaBusca },
    { id: "livre", titulo: textosDiario.adicionar.abaLivre },
  ];

  return (
    <Modal
      animationType="slide"
      onRequestClose={aoFechar}
      presentationStyle="pageSheet"
      visible
    >
      <SafeAreaView style={estilos.modal}>
        <ScrollView
          contentContainerStyle={estilos.modalConteudo}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={estilos.titulo}>{textosDiario.adicionar.titulo}</Text>
          <View style={estilos.abas}>
            {abas.map((opcao) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: aba === opcao.id }}
                key={opcao.id}
                onPress={() => setAba(opcao.id)}
                style={({ pressed }) => [
                  estilos.aba,
                  aba === opcao.id && estilos.abaAtiva,
                  pressed && estilos.pressionado,
                ]}
              >
                <Text
                  style={[
                    estilos.abaTexto,
                    aba === opcao.id && estilos.abaTextoAtivo,
                  ]}
                >
                  {opcao.titulo}
                </Text>
              </Pressable>
            ))}
          </View>

          {aba === "plano" ? (
            carregandoAtalhos ? (
              <ActivityIndicator
                color={tema.cores.primaria}
                size="large"
                style={estilos.carregando}
              />
            ) : erroAtalhos ? (
              <>
                <AvisoErro mensagem={erroAtalhos} />
                <BotaoSecundario
                  aoPressionar={() => {
                    setCarregandoAtalhos(true);
                    setErroAtalhos(null);
                    setTentativaAtalhos((atual) => atual + 1);
                  }}
                  titulo={textosDiario.tentarDeNovo}
                />
              </>
            ) : !atalhos?.plano ? (
              <Text style={estilos.ajuda}>
                {textosDiario.adicionar.planoSemPlano}
              </Text>
            ) : (
              <>
                <Text style={estilos.ajuda}>
                  {textosDiario.adicionar.planoDescricao(atalhos.plano.nome)}
                </Text>
                {atalhos.refeicoes.map((refeicao) => (
                  <View key={refeicao.id} style={estilos.grupoPlano}>
                    <Text style={estilos.grupoTitulo}>
                      {refeicao.nome}
                      {refeicao.horario ? ` · ${refeicao.horario}` : ""}
                    </Text>
                    {refeicao.itens.map((item) => (
                      <LinhaAlimento
                        detalhe={[
                          porcaoTextoDoRascunho(rascunhoDoPlano(item)),
                          item.energiaKcal !== null
                            ? `${formatarNumero(item.energiaKcal, 0)} kcal`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        key={item.itemPlanoId}
                        nome={item.alimentoNome}
                        aoPressionar={() => aoAdicionar(rascunhoDoPlano(item))}
                      />
                    ))}
                  </View>
                ))}
              </>
            )
          ) : null}

          {aba === "busca" ? (
            <BuscaAlimentos aoAdicionar={aoAdicionar} tokenValido={tokenValido} />
          ) : null}
          {aba === "livre" ? <AnotacaoLivre aoAdicionar={aoAdicionar} /> : null}

          <BotaoSecundario aoPressionar={aoFechar} titulo={textosDiario.voltar} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function LinhaAlimento({
  nome,
  detalhe,
  aoPressionar,
}: {
  nome: string;
  detalhe: string;
  aoPressionar: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={aoPressionar}
      style={({ pressed }) => [
        estilos.linhaAlimento,
        pressed && estilos.pressionado,
      ]}
    >
      <View style={estilos.itemTexto}>
        <Text style={estilos.itemNome}>{nome}</Text>
        {detalhe ? <Text style={estilos.itemDetalhe}>{detalhe}</Text> : null}
      </View>
      <Text style={estilos.adicionarSinal}>+</Text>
    </Pressable>
  );
}

function BuscaAlimentos({
  aoAdicionar,
  tokenValido,
}: {
  aoAdicionar: (item: ItemRascunho) => void;
  tokenValido: () => Promise<string | null>;
}) {
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<AlimentoBuscaDiario[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [buscou, setBuscou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const sequencia = useRef(0);

  useEffect(() => {
    const busca = termo.trim();
    if (busca.length < 2) return;
    const minhaSequencia = ++sequencia.current;
    const relogio = setTimeout(() => {
      void (async () => {
        try {
          const token = await tokenValido();
          if (!token) throw new Error(textosDiario.sessaoExpirou);
          const resposta = await apiDiarioBuscarAlimentos(token, busca);
          if (sequencia.current !== minhaSequencia) return;
          setResultados(resposta.alimentos);
          setBuscou(true);
          setErro(null);
        } catch (falha) {
          if (sequencia.current !== minhaSequencia) return;
          setErro(
            ehSessaoExpirada(falha)
              ? textosDiario.sessaoExpirou
              : mensagemAmigavel(falha, textosDiario.erroCarregar),
          );
        } finally {
          if (sequencia.current === minhaSequencia) setBuscando(false);
        }
      })();
    }, 350);
    return () => clearTimeout(relogio);
  }, [termo, tokenValido]);

  return (
    <>
      <CampoTexto
        autoCapitalize="none"
        onChangeText={(texto) => {
          setTermo(texto);
          setBuscando(texto.trim().length >= 2);
          if (texto.trim().length < 2) setBuscou(false);
        }}
        placeholder={textosDiario.adicionar.buscaExemplo}
        rotulo={textosDiario.adicionar.buscaRotulo}
        value={termo}
      />
      {termo.trim().length > 0 && termo.trim().length < 2 ? (
        <Text style={estilos.ajuda}>{textosDiario.adicionar.buscaCurta}</Text>
      ) : null}
      {buscando ? (
        <Text style={estilos.ajuda}>{textosDiario.adicionar.buscando}</Text>
      ) : null}
      {erro ? <AvisoErro mensagem={erro} /> : null}
      {buscou && !buscando && termo.trim().length >= 2 && resultados.length === 0 ? (
        <Text style={estilos.ajuda}>{textosDiario.adicionar.buscaVazia}</Text>
      ) : null}
      {(termo.trim().length >= 2 ? resultados : []).map((alimento) => (
        <LinhaAlimento
          detalhe={[
            alimento.grupo,
            alimento.energiaKcal !== null
              ? textosDiario.adicionar.por100g(
                  formatarNumero(
                    (alimento.energiaKcal * 100) / alimento.porcaoReferencia,
                    0,
                  ),
                )
              : textosDiario.adicionar.semKcal,
            alimento.medidas.length > 0
              ? alimento.medidas.map((medida) => medida.descricao).join(", ")
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          key={alimento.id}
          nome={alimento.nome}
          aoPressionar={() => aoAdicionar(rascunhoDaBusca(alimento))}
        />
      ))}
    </>
  );
}

function AnotacaoLivre({
  aoAdicionar,
}: {
  aoAdicionar: (item: ItemRascunho) => void;
}) {
  const [nome, setNome] = useState("");
  const [gramas, setGramas] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  function adicionar() {
    if (!nome.trim()) {
      setErro(textosDiario.adicionar.livreRotulo);
      return;
    }
    const gramasNumero = gramas.trim() ? parseQuantidade(gramas) : null;
    if (gramas.trim() && gramasNumero === null) {
      setErro(textosDiario.quantidade.invalida);
      return;
    }
    aoAdicionar(rascunhoLivre(nome.trim(), gramasNumero));
  }

  return (
    <>
      <Text style={estilos.ajuda}>{textosDiario.adicionar.livreDescricao}</Text>
      <CampoTexto
        maxLength={255}
        onChangeText={setNome}
        placeholder={textosDiario.adicionar.livreExemplo}
        rotulo={textosDiario.adicionar.livreRotulo}
        value={nome}
      />
      <CampoTexto
        keyboardType="decimal-pad"
        onChangeText={setGramas}
        placeholder="80"
        rotulo={textosDiario.adicionar.livreGramas}
        value={gramas}
      />
      {erro ? <AvisoErro mensagem={erro} /> : null}
      <BotaoPrimario
        aoPressionar={adicionar}
        titulo={textosDiario.adicionar.livreAdicionar}
      />
    </>
  );
}

function EditorQuantidade({
  item,
  aoFechar,
  aoConfirmar,
}: {
  item: ItemRascunho;
  aoFechar: () => void;
  aoConfirmar: (item: ItemRascunho) => void;
}) {
  const medidas = medidasDoRascunho(item);
  const [modo, setModo] = useState<"medida" | "gramas">(
    medidas.length > 0 ? "medida" : "gramas",
  );
  const [medida, setMedida] = useState<MedidaOpcao | null>(medidas[0] ?? null);
  const [quantidade, setQuantidade] = useState(() =>
    item.porcao.modo === "medida"
      ? String(item.porcao.quantidade).replace(".", ",")
      : item.fonte.tipo === "plano" || item.fonte.tipo === "existente"
        ? String(item.fonte.item.quantidadeMedida ?? 1).replace(".", ",")
        : "1",
  );
  const [gramas, setGramas] = useState(() => {
    if (item.porcao.modo === "gramas") return String(item.porcao.gramas);
    if (item.porcao.modo === "livre") {
      return item.porcao.gramas !== null ? String(item.porcao.gramas) : "";
    }
    if (item.fonte.tipo === "plano" || item.fonte.tipo === "existente") {
      return item.fonte.item.gramas !== null
        ? String(item.fonte.item.gramas)
        : "";
    }
    return "";
  });
  const [erro, setErro] = useState<string | null>(null);

  function confirmar() {
    if (modo === "medida") {
      const valor = parseQuantidade(quantidade);
      if (!medida || valor === null) {
        setErro(textosDiario.quantidade.invalida);
        return;
      }
      aoConfirmar({
        ...item,
        porcao: {
          modo: "medida",
          medidaId: medida.medidaId,
          descricao: medida.descricao,
          quantidade: valor,
          gramasPorMedida: medida.gramas,
        },
      });
      return;
    }
    if (item.fonte.tipo === "livre" && !gramas.trim()) {
      aoConfirmar({ ...item, porcao: { modo: "livre", gramas: null } });
      return;
    }
    const valor = parseQuantidade(gramas);
    if (valor === null) {
      setErro(textosDiario.quantidade.invalida);
      return;
    }
    aoConfirmar(
      item.fonte.tipo === "livre"
        ? { ...item, porcao: { modo: "livre", gramas: valor } }
        : { ...item, porcao: { modo: "gramas", gramas: valor } },
    );
  }

  return (
    <Modal
      animationType="slide"
      onRequestClose={aoFechar}
      presentationStyle="pageSheet"
      visible
    >
      <SafeAreaView style={estilos.modal}>
        <ScrollView
          contentContainerStyle={estilos.modalConteudo}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={estilos.titulo}>{textosDiario.quantidade.titulo}</Text>
          <Text style={estilos.ajuda}>{item.nome}</Text>

          {medidas.length > 0 ? (
            <View style={estilos.abas}>
              {(
                [
                  ["medida", textosDiario.quantidade.emMedidas],
                  ["gramas", textosDiario.quantidade.emGramas],
                ] as const
              ).map(([opcao, titulo]) => (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: modo === opcao }}
                  key={opcao}
                  onPress={() => setModo(opcao)}
                  style={({ pressed }) => [
                    estilos.aba,
                    modo === opcao && estilos.abaAtiva,
                    pressed && estilos.pressionado,
                  ]}
                >
                  <Text
                    style={[
                      estilos.abaTexto,
                      modo === opcao && estilos.abaTextoAtivo,
                    ]}
                  >
                    {titulo}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {modo === "medida" && medidas.length > 0 ? (
            <>
              {medidas.map((opcao) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    selected:
                      medida?.descricao === opcao.descricao &&
                      medida?.gramas === opcao.gramas &&
                      medida?.medidaId === opcao.medidaId,
                  }}
                  key={`${opcao.medidaId ?? opcao.descricao}-${opcao.gramas}`}
                  onPress={() => setMedida(opcao)}
                  style={({ pressed }) => [
                    estilos.linhaAlimento,
                    medida?.descricao === opcao.descricao &&
                      medida?.gramas === opcao.gramas &&
                      medida?.medidaId === opcao.medidaId &&
                      estilos.linhaSelecionada,
                    pressed && estilos.pressionado,
                  ]}
                >
                  <View style={estilos.itemTexto}>
                    <Text style={estilos.itemNome}>{opcao.descricao}</Text>
                    <Text style={estilos.itemDetalhe}>
                      {formatarNumero(opcao.gramas, 0)} g
                      {opcao.padrao === true
                        ? ` · ${textosDiario.quantidade.padrao}`
                        : opcao.padrao === false
                          ? ` · ${textosDiario.quantidade.daNutricionista}`
                          : ""}
                    </Text>
                  </View>
                </Pressable>
              ))}
              <CampoTexto
                keyboardType="decimal-pad"
                onChangeText={setQuantidade}
                placeholder="1,5"
                rotulo={textosDiario.quantidade.rotuloMedida}
                value={quantidade}
              />
            </>
          ) : (
            <CampoTexto
              keyboardType="decimal-pad"
              onChangeText={setGramas}
              placeholder="120"
              rotulo={textosDiario.quantidade.rotuloGramas}
              value={gramas}
            />
          )}

          {erro ? <AvisoErro mensagem={erro} /> : null}
          <BotaoPrimario
            aoPressionar={confirmar}
            titulo={textosDiario.quantidade.confirmar}
          />
          <BotaoSecundario aoPressionar={aoFechar} titulo={textosDiario.voltar} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  modal: { flex: 1, backgroundColor: tema.cores.fundo },
  modalConteudo: {
    paddingHorizontal: tema.espacamentos.grande,
    paddingTop: tema.espacamentos.grande,
    paddingBottom: tema.espacamentos.extraGrande,
  },
  titulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.titulo,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginBottom: tema.espacamentos.medio,
  },
  rotulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
    marginBottom: 6,
  },
  ajuda: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.corpo,
    lineHeight: 21,
    marginBottom: tema.espacamentos.medio,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tema.espacamentos.pequeno,
    marginBottom: tema.espacamentos.medio,
  },
  chip: {
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.medio,
  },
  chipAtivo: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  chipTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "600",
  },
  chipTextoAtivo: { color: tema.cores.sobrePrimaria },
  listaItens: { gap: tema.espacamentos.pequeno },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.pequeno,
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    padding: tema.espacamentos.medio,
  },
  itemTexto: { flex: 1 },
  itemNome: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.corpo,
    fontWeight: "600",
  },
  itemDetalhe: {
    color: tema.cores.textoSuave,
    fontSize: tema.tipografia.legenda,
    lineHeight: 18,
    marginTop: 2,
  },
  acaoItem: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  acaoItemTexto: {
    color: tema.cores.primariaEscura,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  acaoRemoverTexto: {
    color: tema.cores.erro,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
  },
  espaco: { height: tema.espacamentos.medio },
  fotoPrevia: {
    width: "100%",
    height: 200,
    borderRadius: tema.raios.cartao,
    marginBottom: tema.espacamentos.pequeno,
    backgroundColor: tema.cores.superficie,
  },
  abas: {
    flexDirection: "row",
    gap: tema.espacamentos.pequeno,
    marginBottom: tema.espacamentos.medio,
  },
  aba: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    borderRadius: tema.raios.botao,
    borderWidth: 1,
    borderColor: tema.cores.borda,
    backgroundColor: tema.cores.superficie,
    paddingHorizontal: tema.espacamentos.pequeno,
  },
  abaAtiva: {
    backgroundColor: tema.cores.primaria,
    borderColor: tema.cores.primaria,
  },
  abaTexto: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.legenda,
    fontWeight: "700",
    textAlign: "center",
  },
  abaTextoAtivo: { color: tema.cores.sobrePrimaria },
  carregando: { marginVertical: tema.espacamentos.grande },
  grupoPlano: { marginBottom: tema.espacamentos.medio },
  grupoTitulo: {
    color: tema.cores.texto,
    fontSize: tema.tipografia.subtitulo,
    fontWeight: "700",
    marginBottom: tema.espacamentos.pequeno,
  },
  linhaAlimento: {
    flexDirection: "row",
    alignItems: "center",
    gap: tema.espacamentos.medio,
    backgroundColor: tema.cores.superficie,
    borderColor: tema.cores.borda,
    borderWidth: 1,
    borderRadius: tema.raios.cartao,
    minHeight: 56,
    padding: tema.espacamentos.medio,
    marginBottom: tema.espacamentos.pequeno,
  },
  linhaSelecionada: { borderColor: tema.cores.primaria, borderWidth: 2 },
  adicionarSinal: {
    color: tema.cores.primaria,
    fontSize: 24,
    fontWeight: "700",
  },
  pressionado: { opacity: 0.75, transform: [{ scale: 0.99 }] },
});
