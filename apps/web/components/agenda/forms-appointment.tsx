import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { ATENDIMENTOS, TIPOS_CONSULTA, LOCAIS, Sex, ATENDIMENTOS_LABELS, TIPOS_CONSULTA_LABELS, LOCAIS_LABELS, AppointmentCreateInput, PatientRecord, PatientPage, DURATION_APPOINTMENT_LABELS, DURATION_APPOINTMENT, AppointmentRecord, Atendimentos, DEFAULT_SETTINGS, isForaDoExpediente } from "@salgaapp/shared";
import { isDateInPast, toISODate } from "../../utils/date";
import { useAppointmentContext } from "../../stores/appointment-store";
import { useSettingsStore } from "../../stores/settings-store";
import { Autocomplete } from "../ui/autocomplete";
import { InputDate, InputSelect, InputSex, InputText, InputTime } from "../ui/input";

type TipoConsulta = (typeof TIPOS_CONSULTA)[number];
type Local = (typeof LOCAIS)[number];

type NewAppointmentPayload = {
  paciente: string;
  pacienteId?: string;
  data: string; // YYYY-MM-DD
  dataNascimento: string; // YYYY-MM-DD
  sexo: Sex;
  horario: string; // HH:mm
  duracao: number; // in minutes
  atendimento: Atendimentos;
  tipoConsulta: TipoConsulta;
  local: Local;
  note?: string;
  contato?: string;
}

type FormsNewAppointmentProps = {
  data?: AppointmentCreateInput;
  onClose: () => void;
  onCreated?: (appointment: AppointmentRecord) => void;
};

export function FormsNewAppointment( { data, onClose, onCreated }: FormsNewAppointmentProps) {
  const [newName, setNewName] = useState<string>('');
  const [patientId, setPatientId] = useState<string>('');
  const [newDate, setNewDate] = useState(''); // YYYY-MM-DD
  const [newDuration, setNewDuration] = useState<string>(String(DEFAULT_SETTINGS.duracaoConsultaPadraoMin));
  const [outOfHoursWarning, setOutOfHoursWarning] = useState<string | null>(null);
  const durationTouched = useRef(false);

  const settings = useSettingsStore((state) => state.settings);
  const loadSettings = useSettingsStore((state) => state.loadSettings);
  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // A duração padrão vem das configurações; só aplica antes de o usuário
  // tocar no campo, para não desfazer uma escolha dele.
  useEffect(() => {
    if (settings && !durationTouched.current) {
      setNewDuration(String(settings.duracaoConsultaPadraoMin));
    }
  }, [settings]);
  const [newType, setNewType] = useState<Atendimentos>(ATENDIMENTOS.PARTICULAR);
  const [newKind, setNewKind] = useState<TipoConsulta>('consulta_de_retorno');
  const [newLocation, setNewLocation] = useState<Local>('consultorio');
  const [newTime, setNewTime] = useState('14:00');
  const [newBirthDate, setNewBirthDate] = useState(''); // YYYY-MM-DD

  // A data "de hoje" só é definida após a montagem: avaliar new Date() no
  // estado inicial gravaria a data do build (exportação estática) e
  // divergiria na hidratação.
  useEffect(() => {
    const hoje = new Date().toLocaleDateString('en-CA');
    setNewDate((current) => current || hoje);
    setNewBirthDate((current) => current || hoje);
  }, []);
  const [newSex, setNewSex] = useState<Sex>('M');
  const [newContact, setNewContact] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const [selectedPatient, setSelectedPatient] =
  useState<PatientRecord | null>(null);
  const [isEditable, setIsEditable] = useState<boolean>(true);

  function handlePatientSelect(patient: PatientRecord) {

    setSelectedPatient(patient);
    setIsEditable(false);
    setNewName(patient.nome);
    setPatientId(patient.id);
    // dataNascimento já vem da API em AAAA-MM-DD (mesma convenção do seed
    // e do schema do paciente); toISODate só entende DD/MM/AAAA e devolvia
    // null para o ISO — o nascimento ia nulo no payload e a API respondia
    // DADOS_INVALIDOS ao agendar qualquer paciente existente.
    setNewBirthDate(
      patient.dataNascimento.includes("/")
        ? toISODate(patient.dataNascimento) ?? ""
        : patient.dataNascimento,
    );
    setNewSex(patient.sexo);
    setNewContact(patient.contato || "");
  }

  const patientAppointment = useAppointmentContext((state) => state.patient);
  const clearPatient = useAppointmentContext((state) => state.clearPatient);

  useEffect(() => {
    if (!data) {
      return;
    }
    setNewDate(data.data);
  }, [data]);

  useEffect(() => {
    if (!patientAppointment) return;

    setNewName(patientAppointment.nome);
    setPatientId(patientAppointment.id);
    // dataNascimento já é AAAA-MM-DD: passar por `new Date(...).
    // toLocaleDateString("en-CA")` voltava um dia (meia-noite UTC vira
    // 21h do dia anterior em America/Sao_Paulo).
    setNewBirthDate(patientAppointment.dataNascimento);
    setNewSex(patientAppointment.sexo);
    setNewContact(patientAppointment.contato || "");
  }, [patientAppointment]);

  const fetchPatients = useCallback(
    async (query: string, signal: AbortSignal) => {
      const response = await apiRequest<{ pacientes: PatientPage }>(
        `/patients?q=${encodeURIComponent(query)}&page=1&pageSize=10`,
        { signal }
      );

      return response.pacientes.items;
    },
    []
  );

  async function addAppointment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newName.trim() || loading) return;

    if (isDateInPast(newDate, newTime)) {
      toast.error("Só são permitidos agendamentos para datas futuras.");
      return;
    }

    // Fora do expediente não bloqueia: pede confirmação e só então agenda.
    const expediente = settings ?? DEFAULT_SETTINGS;
    if (!outOfHoursWarning) {
      const fora = isForaDoExpediente(newDate, newTime, Number(newDuration), expediente);
      if (fora.fora) {
        setOutOfHoursWarning(
          fora.motivo === "fora dos dias de atendimento"
            ? "Você não atende neste dia da semana, segundo as suas configurações."
            : `Este horário está fora do seu expediente (${expediente.horaInicioExpediente}–${expediente.horaFimExpediente}).`,
        );
        return;
      }
    }

    const payload: NewAppointmentPayload = {
      paciente: newName.trim(),
      // pacienteId vazio ("") não é UUID válido: o schema da API rejeitava
      // o payload mesmo sem paciente selecionado. Só envia quando há um.
      ...(patientId ? { pacienteId: patientId } : {}),
      data: newDate,
      horario: newTime,
      duracao: Number(newDuration),
      atendimento: newType,
      tipoConsulta: newKind,
      local: newLocation,
      dataNascimento: newBirthDate,
      sexo: newSex,
      contato: newContact?.trim() || undefined,
    };

    setLoading(true);
    try {
      // Confirmação dupla em persona (vale para agenda, dashboard e
      // lista de pacientes: todos abrem este mesmo formulário).
      if (
        !(await confirmarAcaoEmPersona(
          "Esta criação altera os dados desse nutricionista",
        ))
      ) {
        return;
      }
      const response = await apiRequest<{ agendamento: AppointmentRecord }>("/appointments", { method: "POST", data: payload });

      onCreated?.(response.agendamento!);
      toast.success("Atendimento agendado com sucesso.");
      clearPatient();
      onClose();
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : "Não foi possível criar o agendamento."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleChangePatient() {
    setIsEditable(false);
    setNewName("");
    setSelectedPatient(null);
    // Sem isto, o pacienteId da seleção anterior seguia no payload e o
    // agendamento era vinculado ao paciente errado.
    setPatientId("");
    setIsEditable(true);
    setNewBirthDate(new Date().toLocaleDateString("en-CA"));
    setNewContact("");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-appointment-title"
      className="my-auto w-full rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
            AGENDAMENTO
          </div>
          <h2
            id="new-appointment-title"
            className="text-[20px] font-bold tracking-[-.5px] text-[var(--ink)]"
          >
            Novo Atendimento
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Crie um horário na sua agenda.
          </p>
        </div>
      </div>
      <form onSubmit={addAppointment} className="space-y-4">
        <label className="block">
          <div className="flex items-center justify-between">
            <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
              Nome do paciente <span className="text-[var(--red-text)]">*</span>
            </span>
            {!isEditable && (
              <button
                type="button"
                onClick={() => {handleChangePatient();}}
                className="mb-2 text-[11px] font-semibold text-[var(--ink-soft)] underline"
                >
                Trocar paciente
              </button>
            )}
          </div>
          <Autocomplete<PatientRecord>
            value={newName}
            disabled={!isEditable}
            onChange={(value) => {
              setNewName(value);
              setSelectedPatient(null);
            }}
            onSelect={(patient) => handlePatientSelect(patient)}
            fetchSuggestions={fetchPatients}
            getOptionLabel={(patient) => patient.nome}
            getOptionValue={(patient) => patient.id}
            placeholder="Ex.: Ana Carolina Souza"
            minChars={3}
            debounce={300}
            required
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <InputDate
            id="appointment-birthdate-input"
            label="Data de Nascimento"
            required
            disabled={!isEditable}
            value={newBirthDate}
            onChange={(value) => setNewBirthDate(value)}
          />
          <InputSex
            id="appointment-sex-select"
            required
            disabled={!isEditable}
            value={newSex}
            onChange={(value) => setNewSex(value)}
          />
        </div>
        <InputText
          id="appointment-contact-input"
          label="Contato Principal"
          required
          disabled={!isEditable}
          value={newContact}
          onChange={(value) => setNewContact(value)}
          placeholder="Digite o telefone ou e-mail"
        />
        <div className="grid grid-cols-2 gap-3">
          <InputDate
            id="appointment-date-input"
            label="Data"
            required
            value={newDate}
            onChange={(value) => {
              setNewDate(value);
              setOutOfHoursWarning(null);
            }}
          />
          <InputTime
            id="appointment-time-input"
            label="Horário"
            required
            value={newTime}
            onChange={(value) => {
              setNewTime(value);
              setOutOfHoursWarning(null);
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <InputSelect
            id="appointment-duration-select"
            label="Duração"
            required
            value={newDuration}
            onChange={(value) => {
              durationTouched.current = true;
              setNewDuration(value);
              setOutOfHoursWarning(null);
            }}
            options={DURATION_APPOINTMENT.map((duration) => ({
              value: duration.toString(),
              label: DURATION_APPOINTMENT_LABELS[duration],
            }))}
          />
          <InputSelect
            id="appointment-type-select"
            label="Atendimento"
            required
            value={newType}
            onChange={(value) => setNewType(value as Atendimentos)}
            options={Object.values(ATENDIMENTOS).map((atendimento) => ({
              value: atendimento,
              label: ATENDIMENTOS_LABELS[atendimento],
            }))}
          />
        </div>
        <InputSelect
          id="appointment-kind-select"
          label="Tipo de consulta"
          required
          value={newKind}
          onChange={(value) => setNewKind(value as TipoConsulta)}
          options={TIPOS_CONSULTA.map((tipoConsulta) => ({
            value: tipoConsulta,
            label: TIPOS_CONSULTA_LABELS[tipoConsulta],
          }))}
        />
        <InputSelect
          id="appointment-location-select"
          label="Local"
          required
          value={newLocation}
          onChange={(value) => setNewLocation(value as Local)}
          options={LOCAIS.map((local) => ({
            value: local,
            label: LOCAIS_LABELS[local],
          }))}
        />
        {outOfHoursWarning && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] p-3"
          >
            <p className="text-[11px] font-semibold text-[var(--amber-text)]">
              Horário fora do expediente
            </p>
            <p className="mt-1 text-[11px] leading-5 text-[var(--amber-text)]">
              {outOfHoursWarning} Deseja agendar mesmo assim?
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-[#8a6d1a] px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                Agendar mesmo assim
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] font-semibold text-[var(--amber-text)]"
                onClick={() => setOutOfHoursWarning(null)}
              >
                Ajustar horário
              </button>
            </div>
          </div>
        )}
        <p className="rounded-lg bg-[var(--panel-soft)] p-3 text-[10px] leading-4 text-[var(--muted)]">
          A consulta ficará como “Aguardando confirmação”. É necessário confirmar a consulta antes do início do atendimento.
        </p>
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
            {loading ? "Salvando..." : "Adicionar à agenda"}
          </button>
        </div>
      </form>
    </div>
  );
}