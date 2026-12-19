/**
 * Fila de exclusão de arquivos do bucket privado (fechamento do
 * aplicativo do paciente, PR de retenção — ver docs/decisoes.md).
 *
 * A cascata do banco apaga as linhas (paciente → documentos do
 * paciente e registros do diário), mas não alcança o bucket: sem
 * isto, excluir a conta (retenção após 1 ano ou começar do zero)
 * deixava os objetos de exames — e as fotos de refeição do diário,
 * quando existirem — órfãos para sempre, sem nenhuma linha apontando
 * para eles.
 *
 * O desenho: quem apaga os pacientes coleta as chaves ANTES do
 * delete e grava cada uma em `arquivos_pendentes_exclusao` na MESMA
 * transação. A rotina diária de retenção drena a fila: remove o
 * objeto e só então apaga a linha da fila; se o bucket falhar, a
 * linha fica e a próxima passada tenta de novo. Nunca sobra objeto
 * sem registro, e nunca se apaga o registro sem o objeto ter saído.
 *
 * A `origem` viaja com a chave: logo mora no bucket de logos
 * (`S3_BUCKET`) e exame/foto no bucket de arquivos de paciente
 * (`S3_BUCKET_PACIENTES`). Apagar a chave no bucket errado é
 * "sucesso" no S3 e o objeto de verdade ficaria órfão.
 */

export type OrigemArquivoPendente = "logo" | "paciente";

type TxArquivosPendentes = {
  documentoPaciente: {
    findMany: (args: {
      where: { paciente: { nutricionistaId: string } };
      select: { arquivoChave: true };
    }) => Promise<{ arquivoChave: string }[]>;
  };
  registroDiario: {
    findMany: (args: {
      where: {
        paciente: { nutricionistaId: string };
        fotoChave: { not: null };
      };
      select: { fotoChave: true };
    }) => Promise<{ fotoChave: string | null }[]>;
  };
  arquivoPendenteExclusao: {
    createMany: (args: {
      data: { chave: string; origem: OrigemArquivoPendente }[];
      skipDuplicates: boolean;
    }) => Promise<{ count: number }>;
  };
};

/**
 * Coleta as chaves dos arquivos de todos os pacientes da conta
 * (exames/documentos e fotos do diário) mais a logo, e enfileira
 * para exclusão. Deve rodar dentro da transação que apaga os
 * pacientes, antes do delete deles. Devolve quantas chaves foram
 * enfileiradas (sem duplicar chave já pendente).
 */
export async function enfileirarArquivosDaConta(
  tx: TxArquivosPendentes,
  nutricionistaId: string,
  logoPath: string | null,
): Promise<number> {
  // Sequencial de propósito: dentro de transação interativa do
  // Prisma as consultas dividem a mesma conexão.
  const documentos = await tx.documentoPaciente.findMany({
    where: { paciente: { nutricionistaId } },
    select: { arquivoChave: true },
  });
  const registrosComFoto = await tx.registroDiario.findMany({
    where: { paciente: { nutricionistaId }, fotoChave: { not: null } },
    select: { fotoChave: true },
  });

  const pendentes = new Map<string, { chave: string; origem: OrigemArquivoPendente }>();
  const enfileirar = (chave: string, origem: OrigemArquivoPendente) =>
    pendentes.set(`${origem}:${chave}`, { chave, origem });
  for (const documento of documentos) {
    enfileirar(documento.arquivoChave, "paciente");
  }
  for (const registro of registrosComFoto) {
    if (registro.fotoChave) enfileirar(registro.fotoChave, "paciente");
  }
  if (logoPath) enfileirar(logoPath, "logo");
  if (pendentes.size === 0) return 0;

  const resultado = await tx.arquivoPendenteExclusao.createMany({
    data: [...pendentes.values()],
    skipDuplicates: true,
  });
  return resultado.count;
}
