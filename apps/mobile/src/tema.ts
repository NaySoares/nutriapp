/**
 * Tema do aplicativo do paciente — mesma identidade do sistema web:
 * verde #287653 sobre fundo claro #f6f8f5.
 *
 * Fonte única das cores e medidas: telas novas devem importar daqui em vez
 * de repetir valores soltos, para o aplicativo inteiro mudar junto quando a
 * identidade mudar.
 */
export const tema = {
  cores: {
    /** Verde principal da marca (botões, destaques, links). */
    primaria: "#287653",
    /** Verde mais escuro, para texto sobre fundo claro quando o principal fica leve. */
    primariaEscura: "#1d5c3f",
    /** Verde bem claro de fundo (bolha da própria mensagem; mesmo --green-soft da web). */
    primariaSuave: "#e9f5ed",
    /** Fundo das telas. */
    fundo: "#f6f8f5",
    /** Fundo de cartões e blocos sobre o fundo da tela. */
    superficie: "#ffffff",
    /** Texto principal. */
    texto: "#1a2b22",
    /** Texto secundário (legendas, explicações). */
    textoSuave: "#5a6d62",
    /** Linhas e contornos discretos. */
    borda: "#dbe5dd",
    /** Texto sobre a cor primária (ex.: dentro de um botão verde). */
    sobrePrimaria: "#ffffff",
    /** Fundo verde suave de destaque (próxima refeição, item marcado). */
    destaqueFundo: "#e9f5ed",
    /** Erro de formulário ou de acesso (texto e contorno). */
    erro: "#b3261e",
    /** Fundo suave do aviso de erro. */
    erroFundo: "#fbeae8",
    /** Fundo suave do aviso de atendimento pausado/encerrado. */
    avisoFundo: "#fdf3e0",
    /** Texto do aviso de atendimento pausado/encerrado. */
    avisoTexto: "#6b4e12",
  },
  espacamentos: {
    pequeno: 8,
    medio: 16,
    grande: 24,
    extraGrande: 40,
  },
  raios: {
    cartao: 16,
    botao: 12,
  },
  tipografia: {
    titulo: 28,
    subtitulo: 17,
    corpo: 15,
    legenda: 13,
  },
} as const;

export type Tema = typeof tema;
