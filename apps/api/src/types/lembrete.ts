export type LembreteSelect = {
  id: true;
  pacienteId: true;
  nutricionistaId: true;
  titulo: true;
  descricao: true;
  data: true;
  concluido: true;
  criadoEm: true;
  atualizadoEm: true;
};

export type LembreteRow = {
  id: string;
  pacienteId: string;
  nutricionistaId: string;
  titulo: string;
  descricao: string | null;
  data: Date | null;
  concluido: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
};
