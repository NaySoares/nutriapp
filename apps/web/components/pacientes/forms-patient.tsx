import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Mail } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import {
  PatientCreateInput,
  PatientRecord,
  PatientUpdateInput,
  Sex,
} from "@salgaapp/shared";
import {
  convertDateToString,
  formatarDataNascimento,
  isDateInFuture,
  parseDataPaciente,
} from "../../utils/date";
import { InputCPF, InputDate, InputPhone, InputSex, InputText } from "../ui/input";

// Mesmo padrão do FormsNewFood: `data` liga o modo de edição (o
// formulário abre preenchido e salva com PATCH); sem `data`, é cadastro
// (POST). `onCreated` recebe o registro criado ou atualizado — a lista
// atualiza a linha no lugar, sem recarregar.
type FormsNewPatientProps = {
  data?: PatientRecord;
  /** Cadastro a partir de uma consulta sem paciente vinculado: o nome
   * já vem preenchido, mas continua sendo cadastro (POST), não edição. */
  prefill?: { nome?: string };
  onClose: () => void;
  onCreated?: (patient: PatientRecord) => void;
};

export function FormsNewPatient({ data, prefill, onClose, onCreated }: FormsNewPatientProps) {
  const isEditing = data !== null && data !== undefined;
  const [newName, setNewName] = useState<string>(data?.nome ?? prefill?.nome ?? '');
  const [newCpf, setNewCpf] = useState<string>(data?.cpf ?? '');
  const [newEmail, setNewEmail] = useState<string>(data?.email ?? '');
  const [newPhone, setNewPhone] = useState<string>(data?.telefone ?? '');
  // A data "de hoje" só é definida após a montagem: avaliar new Date() no
  // estado inicial gravaria a data do build (exportação estática) e
  // divergiria na hidratação. Em edição, a data inicial é a do paciente
  // (aceita DD/MM/AAAA e AAAA-MM-DD — ver parseDataPaciente).
  const [newBirthDate, setNewBirthDate] = useState<Date | null>(
    () => parseDataPaciente(data?.dataNascimento),
  );

  useEffect(() => {
    if (isEditing) return;
    setNewBirthDate((current) => current ?? new Date());
  }, [isEditing]);
  const [newSex, setNewSex] = useState<Sex>(data?.sexo ?? 'M');
  const [newContact, setNewContact] = useState<string>(data?.contato ?? '');
  const [loading, setLoading] = useState(false);

  // O <input type="date"> devolve AAAA-MM-DD; `new Date("1990-05-20")`
  // interpreta como UTC e, no fuso do usuário (-03), o dia exibido e
  // gravado voltava um dia. Monta a data no fuso local.
  function handleBirthDateChange(value: string) {
    if (!value) {
      setNewBirthDate(null);
      return;
    }
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return;
    setNewBirthDate(new Date(year, month - 1, day));
  }

  async function savePatient(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newName.trim() || loading) return;

    if (!newBirthDate) {
      toast.error("Informe a data de nascimento.");
      return;
    }
    if (isDateInFuture(newBirthDate)) {
      toast.error("A data de nascimento não pode ser no futuro.");
      return;
    }

    setLoading(true);
    try {
      if (
        !(await confirmarAcaoEmPersona(
          "Esta alteração muda os dados desse nutricionista",
        ))
      ) {
        return;
      }
      if (isEditing && data) {
        // Mesmo padrão da ficha: envia só o que mudou para o PATCH.
        // `status` não vai no patch — o formulário não edita status e
        // enviá-lo resetaria um paciente "retorno_pendente" para ativo.
        // CPF não aceita null no update: vazio é omitido (não limpa).
        const patch: PatientUpdateInput = {};
        if (newName.trim() !== data.nome) patch.nome = newName.trim();
        const birthdateText = convertDateToString(newBirthDate);
        if (birthdateText !== formatarDataNascimento(data.dataNascimento))
          patch.dataNascimento = birthdateText;
        if (newSex !== data.sexo) patch.sexo = newSex;
        if (newContact.trim() !== data.contato)
          patch.contato = newContact.trim();
        if (newCpf.trim() !== (data.cpf ?? '') && newCpf.trim() !== '')
          patch.cpf = newCpf.trim();
        if (newEmail.trim() !== (data.email ?? ''))
          patch.email = newEmail.trim() === '' ? null : newEmail.trim();
        if (newPhone.trim() !== (data.telefone ?? ''))
          patch.telefone = newPhone.trim() === '' ? null : newPhone.trim();

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        const response = await apiRequest<{ paciente: PatientRecord }>(
          `/patients/${data.id}`,
          { method: "PATCH", data: patch },
        );
        toast.success("Dados do paciente atualizados.");
        onCreated?.(response.paciente);
        onClose();
        return;
      }

      const payload: PatientCreateInput = {
        nome: newName.trim(),
        dataNascimento: convertDateToString(newBirthDate),
        sexo: newSex,
        contato: newContact.trim(),
        status: "ativo",
        // O formulário já coletava CPF, e-mail e telefone, mas o POST não
        // os enviava — o digitado era descartado em silêncio.
        ...(newCpf.trim() ? { cpf: newCpf.trim() } : {}),
        ...(newEmail.trim() ? { email: newEmail.trim() } : {}),
        ...(newPhone.trim() ? { telefone: newPhone.trim() } : {}),
      };

      const response = await apiRequest<{ paciente: PatientRecord }>(
        "/patients",
        { method: "POST", data: payload },
      );
      toast.success("Paciente cadastrado com sucesso.");
      onCreated?.(response.paciente);
      onClose();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : isEditing
            ? "Não foi possível atualizar o paciente."
            : "Não foi possível cadastrar o paciente."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-form-title"
      className="my-auto w-full rounded-2xl bg-[var(--panel)] p-5 sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
            {isEditing ? "EDIÇÃO" : "CADASTRO"}
          </div>
          <h2
            id="patient-form-title"
            className="text-[20px] font-bold tracking-[-.5px] text-[var(--ink)]"
          >
            {isEditing ? "Editar paciente" : "Novo Paciente"}
          </h2>
        </div>
      </div>
      <form onSubmit={savePatient} className="space-y-4">
        <InputText
          id="patient-name-input"
          label="Nome do Paciente"
          required
          autoFocus
          value={newName}
          onChange={(value) => setNewName(value)}
          placeholder="Ex.: Ana Carolina Souza"
        />
        <div className="grid grid-cols-2 gap-3">
          <InputDate
            id="patient-birthdate-input"
            label="Data de Nascimento"
            required
            value={newBirthDate?.toLocaleDateString("en-CA") ?? ""}
            onChange={handleBirthDateChange}
          />
          <InputSex
            id="patient-sex-select"
            required
            value={newSex}
            onChange={(value) => setNewSex(value)}
          />
        </div>
        <InputCPF
          value={newCpf}
          onChange={(value) => setNewCpf(value)}
        />
        <InputText
          label="Contato Principal"
          id="patient-contact-input"
          helpText="Esse contato será usado para enviar notificações, lembretes e notas fiscais ao paciente."
          required
          value={newContact}
          onChange={(value) => setNewContact(value)}
          placeholder="Repita o e-mail ou o telefone"
          className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
              E-mail
            </span>
            <span className="flex items-center gap-2 rounded-lg border border-[var(--line)] px-3">
              <Mail size={14} className="text-[var(--muted)]" />
              <input
                id="patient-email-input"
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                placeholder="email@exemplo.com"
                className="w-full py-2.5 text-[12px] outline-none"
                />
            </span>
          </label>
          <InputPhone
            id="patient-phone-input"
            value={newPhone}
            onChange={(value) => setNewPhone(value)}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            className="agenda-secondary"
            onClick={() => onClose()}
            disabled={loading}
          >
            Cancelar
          </button>
          <button type="submit" className="agenda-primary" disabled={loading}>
            <Plus size={14} />
            {loading
              ? "Salvando..."
              : isEditing
                ? "Salvar alterações"
                : "Salvar paciente"}
          </button>
        </div>
      </form>
    </div>
  );
}
