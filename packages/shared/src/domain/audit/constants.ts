// Ações registradas na auditoria (coluna `acao` de `auditoria_acessos`).
// O código é o valor gravado no banco; o rótulo é o que a tela exibe.
// Critério (ver docs/decisoes.md): só eventos que mudam estado e são
// relevantes para segurança ou gestão; leituras ficam fora para não
// gerar ruído. O registro é best-effort e nunca guarda senhas ou hashes.
export const AUDIT_ACTIONS = {
  LOGIN_SUCESSO: "Login",
  LOGIN_FALHA: "Falha de login",
  LOGOUT: "Logout",
  CADASTRO: "Cadastro",
  SENHA_RECUPERACAO_SOLICITADA: "Recuperação de senha solicitada",
  SENHA_REDEFINIDA: "Senha redefinida",
  SENHA_RESET_FALHA: "Falha ao redefinir senha",
  PACIENTE_CRIADO: "Paciente criado",
  PACIENTE_ATUALIZADO: "Paciente atualizado",
  PACIENTE_ARQUIVADO: "Paciente arquivado",
  PRONTUARIO_ATUALIZADO: "Prontuário atualizado",
  LEMBRETE_CRIADO: "Lembrete criado",
  LEMBRETE_ATUALIZADO: "Lembrete atualizado",
  LEMBRETE_EXCLUIDO: "Lembrete excluído",
  PAPEL_ALTERADO: "Papel alterado",
  CONSULTA_CRIADA: "Consulta criada",
  CONSULTA_ATUALIZADA: "Consulta atualizada",
  CONSULTA_EXCLUIDA: "Consulta excluída",
  CONSULTA_EXCLUIDA_EM_PERSONA: "Consulta excluída em modo persona",
  PERSONA_INICIADA: "Modo persona iniciado",
  PERSONA_ENCERRADA: "Modo persona encerrado",
  MEDICAO_CRIADA: "Medição criada",
  MEDICAO_ATUALIZADA: "Medição atualizada",
  MEDICAO_EXCLUIDA: "Medição excluída",
  LANCAMENTO_CRIADO: "Lançamento criado",
  LANCAMENTO_ATUALIZADO: "Lançamento atualizado",
  LANCAMENTO_EXCLUIDO: "Lançamento excluído",
  DESPESA_RECORRENTE_CRIADA: "Despesa recorrente criada",
  DESPESA_RECORRENTE_ATUALIZADA: "Despesa recorrente atualizada",
  DESPESA_RECORRENTE_EXCLUIDA: "Despesa recorrente excluída",
  ALIMENTO_CRIADO: "Alimento criado",
  ALIMENTO_ATUALIZADO: "Alimento atualizado",
  ALIMENTO_EXCLUIDO: "Alimento excluído",
  ALIMENTO_ARQUIVADO: "Alimento arquivado",
  ALIMENTO_RESTAURADO: "Alimento restaurado",
  ALIMENTO_MESCLADO: "Alimentos mesclados",
  ALIMENTOS_IMPORTADOS: "Alimentos importados",
  RECEITA_CRIADA: "Receita criada",
  RECEITA_ATUALIZADA: "Receita atualizada",
  RECEITA_EXCLUIDA: "Receita excluída",
  RECEITA_ARQUIVADA: "Receita arquivada",
  RECEITA_RESTAURADA: "Receita restaurada",
  RECEITA_DUPLICADA: "Receita duplicada",
  PLANO_MODELO_CRIADO: "Plano modelo criado",
  PLANO_MODELO_ATUALIZADO: "Plano modelo atualizado",
  PLANO_MODELO_EXCLUIDO: "Plano modelo excluído",
  PLANO_MODELO_DUPLICADO: "Plano modelo duplicado",
  PLANO_MODELO_APLICADO: "Plano modelo aplicado",
  PLANO_PACIENTE_CRIADO: "Plano do paciente criado",
  PLANO_PACIENTE_ATUALIZADO: "Plano do paciente atualizado",
  PLANO_PACIENTE_EXCLUIDO: "Plano do paciente excluído",
  PLANO_PACIENTE_DUPLICADO: "Plano do paciente duplicado",
  PLANO_PACIENTE_REFEICOES_ATUALIZADAS: "Refeições do plano atualizadas",
  SENHA_ALTERADA: "Senha alterada",
  PERFIL_ATUALIZADO: "Perfil atualizado",
  CONFIGURACOES_ATUALIZADAS: "Configurações atualizadas",
  LOGO_ENVIADA: "Logo enviada",
  LOGO_REMOVIDA: "Logo removida",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_ACTION_CODES = Object.keys(
  AUDIT_ACTIONS
) as [AuditAction, ...AuditAction[]];

// Rótulo amigável da coluna `entidade` de `auditoria_acessos` — o que a
// tela de auditoria exibe em vez do valor bruto gravado no banco.
export const AUDIT_ENTIDADES = {
  autenticacao: "Autenticação",
  nutricionista: "Nutricionista",
  sessao: "Sessão",
  paciente: "Paciente",
  prontuario: "Prontuário",
  lembrete: "Lembrete",
  consulta: "Consulta",
  medicao: "Medição",
  lancamento: "Lançamento financeiro",
  despesa_recorrente: "Despesa recorrente",
  alimento: "Alimento",
  receita: "Receita",
  plano_modelo: "Plano modelo",
  plano_paciente: "Plano do paciente",
  perfil: "Perfil",
  configuracoes: "Configurações",
  logo: "Logo",
} as const;
