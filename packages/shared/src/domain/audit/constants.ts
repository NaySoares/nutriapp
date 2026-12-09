// Ações registradas na auditoria (coluna `acao` de `auditoria_acessos`).
// O código é o valor gravado no banco; o rótulo é o que a tela exibe.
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
  PAPEL_ALTERADO: "Papel alterado",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_ACTION_CODES = Object.keys(
  AUDIT_ACTIONS
) as [AuditAction, ...AuditAction[]];
