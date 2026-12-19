import type { PacienteAppContaResponse } from "@salgaapp/shared";
import { textosConta } from "./textos";

/**
 * Regras puras da conta e direitos (pacote 11), separadas da tela
 * para conferência em teste: linhas dos dados pessoais, data/hora
 * do aceite e o e-mail do pedido LGPD ao suporte/encarregado
 * (AxiosLab), no mesmo caminho do atendimento encerrado. O pedido
 * só vale quando a pessoa envia o e-mail — nenhum registro é
 * fingido aqui.
 */

export type TipoPedidoConta = "exclusao" | "exportacao";

/** Data/hora curta em pt-BR (ex.: 19/12/2026 às 13:35). */
export function formatarDataHora(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  const dia = data.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const hora = data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${dia} às ${hora}`;
}

/** Só a data em pt-BR (ex.: 19/12/2026). */
export function formatarData(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export type LinhaDadoConta = { rotulo: string; valor: string };

/**
 * Dados pessoais como estão na ficha, na ordem de leitura da tela.
 * Campo vazio na ficha aparece como "Não informado" — nunca some,
 * para a pessoa saber o que pedir para corrigir.
 */
export function linhasDadosConta(
  conta: PacienteAppContaResponse,
  nomeNutricionista: string,
): LinhaDadoConta[] {
  const naoInformado = textosConta.dados.naoInformado;
  return [
    { rotulo: textosConta.dados.nome, valor: conta.paciente.nome },
    { rotulo: textosConta.dados.email, valor: conta.paciente.email },
    {
      rotulo: textosConta.dados.telefone,
      valor: conta.paciente.telefone?.trim() || naoInformado,
    },
    {
      rotulo: textosConta.dados.dataNascimento,
      valor: conta.paciente.dataNascimento?.trim() || naoInformado,
    },
    { rotulo: textosConta.dados.nutricionista, valor: nomeNutricionista },
    {
      rotulo: textosConta.dados.acessoDesde,
      valor: formatarData(conta.acesso.liberadoEm),
    },
  ];
}

const ASSUNTOS: Record<TipoPedidoConta, string> = {
  exclusao: "Pedido de exclusão da conta — aplicativo do paciente",
  exportacao:
    "Pedido de resgate das minhas informações — aplicativo do paciente",
};

const CORPOS: Record<TipoPedidoConta, string> = {
  exclusao:
    "Peço a exclusão da minha conta no aplicativo do paciente do SalgaApp e das minhas informações, conforme os termos que aceitei. Sei que o pedido será avaliado pela administração e pelo encarregado de proteção de dados (AxiosLab) e que a resposta virá para o meu e-mail de acesso.",
  exportacao:
    "Peço o resgate (cópia) das minhas informações do acompanhamento no SalgaApp. Sei que o pedido será avaliado pela administração e pelo encarregado de proteção de dados (AxiosLab) e que as informações serão enviadas para o meu e-mail de acesso.",
};

/**
 * Link `mailto:` do pedido ao suporte/encarregado, já preenchido
 * com quem pede (nome e e-mail de acesso) para a administração
 * identificar a conta sem pedir senha — senha nunca vai no e-mail.
 */
export function linkPedidoLgpd(
  tipo: TipoPedidoConta,
  conta: PacienteAppContaResponse,
): string {
  const suporteEmail = conta.atendimento.suporteEmail;
  const corpo = [
    "Olá, equipe SalgaApp.",
    "",
    CORPOS[tipo],
    "",
    `Nome: ${conta.paciente.nome}`,
    `E-mail de acesso: ${conta.paciente.email}`,
  ].join("\n");
  return (
    `mailto:${suporteEmail}` +
    `?subject=${encodeURIComponent(ASSUNTOS[tipo])}` +
    `&body=${encodeURIComponent(corpo)}`
  );
}
