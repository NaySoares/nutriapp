/**
 * Termos de uso e privacidade do SalgaApp (LGPD) — versão vigente.
 *
 * O texto vive no shared para a tela de consentimento, a aba
 * "Termos e direitos" e o PDF baixado mostrarem exatamente o mesmo
 * documento. Quando o texto mudar de forma relevante, suba
 * `TERMO_VERSAO_ATUAL`: quem consentiu numa versão anterior volta a
 * ver o modal de consentimento no próximo login e a API volta a
 * recusar o uso até o novo aceite (o aceite fica registrado em
 * `consentimentos`, com versão, data/hora e IP).
 *
 * Conteúdo decidido pelo usuário em 2026-12-18: encarregado é a
 * AxiosLab, contato pelo e-mail de suporte; retenção de conta
 * deletada restaurável por 1 ano, financeiro/auditoria por 5 anos
 * anonimizados e logs de acesso por 6 meses. Não prometer além do
 * que o sistema faz.
 */
export const TERMO_VERSAO_ATUAL = "1";

export const TERMO_TITULO = "Termos de uso e privacidade do SalgaApp";

export type SecaoTermo = {
  titulo: string;
  paragrafos: string[];
};

export const TERMO_SECOES: SecaoTermo[] = [
  {
    titulo: "1. O que é o SalgaApp",
    paragrafos: [
      "O SalgaApp é um sistema para nutricionistas organizarem o consultório: cadastro de pacientes, medições e evolução, planos alimentares, agenda de atendimentos e o financeiro da prática. Ao usar o SalgaApp, você concorda com estes termos e com o tratamento dos seus dados como descrito aqui.",
      "O SalgaApp é oferecido pela AxiosLab. Para assuntos de privacidade e proteção de dados, o encarregado é a AxiosLab, e o contato é o e-mail de suporte indicado na tela de consentimento e em Configurações > Termos e direitos.",
    ],
  },
  {
    titulo: "2. Quais dados são tratados",
    paragrafos: [
      "Dados da sua conta: nome, e-mail, CRN, foto/logo do consultório e, quando você preencher, CPF, ano de nascimento, telefone e endereço (usados para a cobrança da assinatura).",
      "Dados do consultório que você cadastra: pacientes e suas informações de saúde (anamnese, medições, prontuário, planos alimentares), agendamentos, lançamentos financeiros e configurações. Esses dados são seus: o SalgaApp os guarda para você trabalhar, e não os usa para outra finalidade.",
      "Dados de uso e segurança: registros de acesso e de ações no sistema (auditoria), endereço IP do aceite destes termos e informações da assinatura e das cobranças.",
    ],
  },
  {
    titulo: "3. Para que os dados são usados",
    paragrafos: [
      "Para o sistema funcionar: manter sua conta, mostrar e guardar os dados do consultório, gerar planos e recibos em PDF, enviar os e-mails que você pede (por exemplo, o plano alimentar ao paciente) e os avisos da conta.",
      "Para cobrar a assinatura, proteger a conta contra acessos indevidos e cumprir obrigações legais e fiscais. Não vendemos seus dados nem os dados dos seus pacientes, e não usamos dados de pacientes para publicidade.",
    ],
  },
  {
    titulo: "4. Sua responsabilidade sobre os dados dos pacientes",
    paragrafos: [
      "Você é o profissional responsável pelos dados de saúde que cadastra dos seus pacientes, inclusive por ter base legal para tratá-los e por mantê-los corretos. O SalgaApp atua como ferramenta de armazenamento e organização a seu serviço.",
      "Mantenha sua senha em sigilo e não compartilhe o acesso à conta. Se suspeitar de acesso indevido, troque a senha e avise o suporte.",
    ],
  },
  {
    titulo: "5. Seus direitos (LGPD)",
    paragrafos: [
      "Em Configurações > Termos e direitos você pode ver e baixar o termo que aceitou, pedir a exclusão da sua conta e pedir o resgate (exportação) das suas informações. Os pedidos são registrados e avaliados pela administração; a resposta e, no caso da exportação, os dados são enviados para o e-mail cadastrado na sua conta.",
      "Você também pode falar com o encarregado (AxiosLab) pelo e-mail de suporte para pedir acesso, correção ou informações sobre o tratamento dos seus dados.",
    ],
  },
  {
    titulo: "6. Por quanto tempo os dados ficam guardados",
    paragrafos: [
      "Conta deletada: ao excluir a conta, ela é encerrada e o login é bloqueado, mas os dados ficam guardados por 1 ano para você poder restaurar a conta como estava. Depois desse prazo, os dados são apagados de verdade.",
      "Registros financeiros e de auditoria são mantidos por 5 anos, de forma anonimizada, para obrigações fiscais e de comprovação. Logs de acesso são mantidos por 6 meses.",
    ],
  },
  {
    titulo: "7. Assinatura e cancelamento",
    paragrafos: [
      "O acesso ao SalgaApp é por assinatura mensal única, com período de teste gratuito para contas novas, conforme as condições mostradas na tela de assinatura. Ao cancelar ou excluir a conta, a renovação é cancelada sem reembolso do período já pago, que vale até o fim.",
    ],
  },
  {
    titulo: "8. Mudanças nestes termos",
    paragrafos: [
      "Se estes termos mudarem, uma nova versão será apresentada no seu próximo acesso e o uso do sistema dependerá do novo aceite. O aceite de cada versão fica registrado com data, hora e endereço IP, e você pode baixar o termo aceito em Configurações > Termos e direitos.",
    ],
  },
];

/** Texto corrido do termo (para e-mail/PDF simples e testes). */
export function textoTermo(): string {
  const linhas = [`${TERMO_TITULO} — versão ${TERMO_VERSAO_ATUAL}`, ""];
  for (const secao of TERMO_SECOES) {
    linhas.push(secao.titulo, ...secao.paragrafos, "");
  }
  return linhas.join("\n").trim();
}
