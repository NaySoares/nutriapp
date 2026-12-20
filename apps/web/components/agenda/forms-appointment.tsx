import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { ATENDIMENTOS, TIPOS_CONSULTA, LOCAIS, Sex, ATENDIMENTOS_LABELS, TIPOS_CONSULTA_LABELS, LOCAIS_LABELS, STATUS_AGENDAMENTO_LABELS, AppointmentCreateInput, PatientRecord, PatientPage, DURATION_APPOINTMENT_LABELS, DURATION_APPOINTMENT, AppointmentRecord, Atendimentos, DEFAULT_SETTINGS, isForaDoExpediente, proximosHorariosLivres, hojeNoFuso, horaNoFuso } from "@salgaapp/shared";
import { diaSemanaCurto, isDateInPast, toISODate } from "../../utils/date";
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
  /** Edição: a consulta a editar (pré-preenche o formulário e o envio vira PATCH). */
  appointment?: AppointmentRecord;
  onClose: () => void;
  onCreated?: (appointment: AppointmentRecord) => void;
  onUpdated?: (appointment: AppointmentRecord) => void;
};

export function FormsNewAppointment( { data, appointment, onClose, onCreated, onUpdated }: FormsNewAppointmentProps) {
  // Edição do agendamento futuro (aviso de consulta futura): ao escolher
  // "Editar agendamento já existente", o formulário vira a edição desse
  // agendamento — salvar faz PATCH nele, sem criar um novo.
  const [editingUpcoming, setEditingUpcoming] = useState<AppointmentRecord | null>(null);
  const effectiveAppointment = appointment ?? editingUpcoming;
  const isEditing = Boolean(effectiveAppointment);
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
  // tocar no campo, para não desfazer uma escolha dele. Na edição não
  // aplica nunca: a duração pré-preenchida é a da consulta.
  useEffect(() => {
    if (isEditing) return;
    if (settings && !durationTouched.current) {
      setNewDuration(String(settings.duracaoConsultaPadraoMin));
    }
  }, [settings, isEditing]);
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
  const [newNote, setNewNote] = useState<string>('');
  const [loading, setLoading] = useState(false);
  // Próxima consulta futura válida do paciente selecionado (só no
  // agendamento, não na edição): avisa sem bloquear — o usuário escolhe
  // editar o agendamento já existente ou manter os dois agendamentos.
  const [upcoming, setUpcoming] = useState<AppointmentRecord | null>(null);
  const [upcomingDismissed, setUpcomingDismissed] = useState(false);
  // Sugestões de horários livres (só na criação): agendamentos existentes
  // para não sugerir horário ocupado, e a data que o usuário escolheu
  // (no campo ou ao clicar num dia da agenda) para partir dela.
  const [existingAppointments, setExistingAppointments] = useState<
    AppointmentRecord[] | null
  >(null);
  const [suggestionsError, setSuggestionsError] = useState(false);
  const [chosenDate, setChosenDate] = useState<string | null>(null);

  useEffect(() => {
    // Na edição não há sugestão: nem busca a lista.
    if (appointment) return;
    let cancelled = false;
    apiRequest<{ agendamentos: AppointmentRecord[] }>("/appointments")
      .then((response) => {
        if (!cancelled) setExistingAppointments(response.agendamentos);
      })
      .catch(() => {
        if (!cancelled) setSuggestionsError(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Critério das sugestões (proximosHorariosLivres, no shared): a partir
  // de agora no fuso das Configurações — ou do início do expediente da
  // data escolhida, quando ela é futura —, só nos dias de atendimento e
  // dentro do expediente configurados, grade de 15 minutos, respeitando
  // a duração do formulário, o intervalo entre consultas e os
  // agendamentos existentes (menos os cancelados), num horizonte de 30
  // dias. Clicar numa sugestão não muda o ponto de partida: a lista fica
  // estável e o horário clicado aparece destacado.
  const suggestedSlots = useMemo(() => {
    if (isEditing || !existingAppointments) return [];
    const expediente = settings ?? DEFAULT_SETTINGS;
    const hoje = hojeNoFuso(expediente.timezone);
    const aPartirDe =
      chosenDate && chosenDate > hoje
        ? { data: chosenDate, horario: expediente.horaInicioExpediente }
        : {
            data: hoje,
            // +1 minuto: a hora atual truncada já pode ter passado.
            horario: (() => {
              const [hora, minuto] = horaNoFuso(expediente.timezone)
                .split(":")
                .map(Number);
              const total = (hora ?? 0) * 60 + (minuto ?? 0) + 1;
              return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
            })(),
          };
    return proximosHorariosLivres({
      aPartirDe,
      duracaoMin: Number(newDuration) || expediente.duracaoConsultaPadraoMin,
      expediente,
      agendamentos: existingAppointments,
    });
  }, [isEditing, existingAppointments, settings, chosenDate, newDuration]);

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
    setChosenDate(data.data);
  }, [data]);

  // Edição: pré-preenche todos os campos da consulta. Nascimento, sexo e
  // contato vêm do cadastro do paciente (GET /patients/:id) quando há
  // vínculo; sem vínculo, só o nome é pré-preenchido (texto livre) e o
  // contato fica em branco — o registro da consulta não guarda contato
  // sem paciente vinculado para exibir aqui. Vale também para a edição
  // do agendamento futuro (effectiveAppointment), não só para o prop.
  useEffect(() => {
    if (!effectiveAppointment) return;
    setNewName(effectiveAppointment.pacienteNome);
    setPatientId(effectiveAppointment.pacienteId ?? "");
    setNewDate(effectiveAppointment.data);
    setNewTime(effectiveAppointment.horario);
    setNewDuration(String(effectiveAppointment.duracao));
    setNewType(effectiveAppointment.atendimento);
    setNewKind(effectiveAppointment.tipoConsulta);
    setNewLocation(effectiveAppointment.local);
    setNewNote(effectiveAppointment.note ?? "");
    if (!effectiveAppointment.pacienteId) return;
    let cancelled = false;
    apiRequest<{ paciente: PatientRecord }>(`/patients/${effectiveAppointment.pacienteId}`)
      .then((response) => {
        if (!cancelled) handlePatientSelect(response.paciente);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveAppointment]);

  // Aviso de consulta futura (só no agendamento): ao selecionar um
  // paciente com vínculo, busca a próxima consulta válida dele. A falha
  // da busca não bloqueia o agendamento — o aviso só não aparece.
  useEffect(() => {
    if (isEditing || !patientId) {
      setUpcoming(null);
      return;
    }
    let cancelled = false;
    setUpcomingDismissed(false);
    apiRequest<{ proximo: AppointmentRecord | null }>(
      `/appointments/paciente/${patientId}/proximos`,
    )
      .then((response) => {
        if (!cancelled) setUpcoming(response.proximo);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [patientId, isEditing]);

  useEffect(() => {
    if (!patientAppointment || isEditing) return;

    setNewName(patientAppointment.nome);
    setPatientId(patientAppointment.id);
    // dataNascimento já é AAAA-MM-DD: passar por `new Date(...).
    // toLocaleDateString("en-CA")` voltava um dia (meia-noite UTC vira
    // 21h do dia anterior em America/Sao_Paulo).
    setNewBirthDate(patientAppointment.dataNascimento);
    setNewSex(patientAppointment.sexo);
    setNewContact(patientAppointment.contato || "");
  }, [patientAppointment, isEditing]);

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

    // Na edição, manter a data/hora originais não é "agendar no passado":
    // o bloqueio só vale quando a data/hora nova está no passado.
    const dataHoraMudou =
      !effectiveAppointment ||
      newDate !== effectiveAppointment.data ||
      newTime !== effectiveAppointment.horario;
    if (dataHoraMudou && isDateInPast(newDate, newTime)) {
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
      ...(newNote.trim() ? { note: newNote.trim() } : {}),
    };

    setLoading(true);
    try {
      // Confirmação dupla em persona (vale para criar e editar: o
      // formulário é o mesmo nos dois casos).
      if (
        !(await confirmarAcaoEmPersona(
          "Esta alteração muda os dados desse nutricionista",
        ))
      ) {
        return;
      }
      if (effectiveAppointment) {
        // Edição: PATCH com os campos editáveis. `pacienteNome`/`contato`
        // acompanham o nome digitado; com paciente vinculado, a API usa o
        // cadastro dele (nome e contato de lá). `note: null` limpa as
        // observações quando o campo fica vazio. Vale também para a edição
        // do agendamento futuro: o PATCH vai para o id dele, sem criar
        // um novo agendamento.
        const response = await apiRequest<{ agendamento: AppointmentRecord }>(
          `/appointments/${effectiveAppointment.id}`,
          {
            method: "PATCH",
            data: {
              ...(patientId ? { pacienteId: patientId } : {}),
              pacienteNome: newName.trim(),
              data: newDate,
              horario: newTime,
              duracao: Number(newDuration),
              atendimento: newType,
              tipoConsulta: newKind,
              local: newLocation,
              note: newNote.trim() ? newNote.trim() : null,
              contato: newContact?.trim() || undefined,
            },
          },
        );

        onUpdated?.(response.agendamento!);
        toast.success("Consulta atualizada com sucesso.");
        onClose();
        return;
      }

      const response = await apiRequest<{ agendamento: AppointmentRecord }>("/appointments", { method: "POST", data: payload });

      onCreated?.(response.agendamento!);
      // Sem paciente selecionado, a API cadastra o paciente junto com a
      // consulta — o retorno diz isso para não parecer que ele sumiu.
      toast.success(
        patientId
          ? "Atendimento agendado com sucesso."
          : "Paciente cadastrado e atendimento agendado com sucesso.",
      );
      clearPatient();
      onClose();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : isEditing
            ? "Não foi possível atualizar a consulta."
            : "Não foi possível criar o agendamento."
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
            {isEditing ? "Editar atendimento" : "Novo Atendimento"}
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {isEditing
              ? "Altere os dados da consulta."
              : "Selecione um paciente ou cadastre um novo ao agendar."}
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
          // Na edição o contato não é obrigatório: a consulta sem paciente
          // vinculado não guarda contato para pré-preencher, e exigir
          // digitá-lo de novo para salvar qualquer alteração travaria a
          // edição (a validação do formulário bloqueia o submit).
          required={!isEditing}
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
              setChosenDate(value);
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
        {!isEditing && (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
            <p className="text-[11px] font-semibold text-[var(--ink-soft)]">
              Próximos horários livres
            </p>
            <p className="mt-0.5 text-[11px] leading-4 text-[var(--muted)]">
              {chosenDate &&
              chosenDate > hojeNoFuso((settings ?? DEFAULT_SETTINGS).timezone)
                ? "A partir da data escolhida, dentro do seu expediente."
                : "A partir de agora, dentro do seu expediente."}{" "}
              Toque num horário para preencher data e horário.
            </p>
            {suggestionsError ? (
              <p className="mt-2 text-[11px] leading-4 text-[var(--red-text)]">
                Não foi possível carregar os horários livres. Você ainda pode
                escolher data e horário manualmente acima.
              </p>
            ) : !existingAppointments ? (
              <p className="mt-2 text-[11px] text-[var(--muted)]">
                Carregando horários livres…
              </p>
            ) : suggestedSlots.length === 0 ? (
              <p className="mt-2 text-[11px] leading-4 text-[var(--muted)]">
                Nenhum horário livre nos próximos 30 dias dentro do seu
                expediente. Você ainda pode escolher data e horário
                manualmente acima.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestedSlots.map((slot) => {
                  const label = `${diaSemanaCurto(slot.data)} ${slot.data.slice(8, 10)}/${slot.data.slice(5, 7)} · ${slot.horario}`;
                  const selected =
                    newDate === slot.data && newTime === slot.horario;
                  return (
                    <button
                      key={`${slot.data}-${slot.horario}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setNewDate(slot.data);
                        setNewTime(slot.horario);
                        setOutOfHoursWarning(null);
                      }}
                      className={`rounded-lg border px-3 py-2 text-[12px] font-semibold ${
                        selected
                          ? "border-[var(--green)] bg-[var(--green)] text-[var(--on-green)]"
                          : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-soft)] hover:bg-[var(--green-soft)]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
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
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Observações
          </span>
          <textarea
            id="appointment-note-input"
            value={newNote}
            onChange={(event) => setNewNote(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ex.: trazer exames recentes"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--line-strong)]"
          />
        </label>
        {upcoming && !upcomingDismissed && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] p-3"
          >
            <p className="text-[11px] font-semibold text-[var(--amber-text)]">
              Este paciente já tem uma consulta futura
            </p>
            <p className="mt-1 text-[11px] leading-5 text-[var(--amber-text)]">
              {new Date(`${upcoming.data}T12:00:00`).toLocaleDateString("pt-BR")} às {upcoming.horario} ·{" "}
              {STATUS_AGENDAMENTO_LABELS[upcoming.status]} ·{" "}
              {TIPOS_CONSULTA_LABELS[upcoming.tipoConsulta]}. Você pode
              editar o agendamento já existente ou manter os dois agendamentos.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setEditingUpcoming(upcoming);
                  setOutOfHoursWarning(null);
                  setUpcomingDismissed(true);
                }}
              >
                Editar agendamento já existente
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px] font-semibold text-[var(--amber-text)]"
                onClick={() => setUpcomingDismissed(true)}
              >
                Manter os dois
              </button>
            </div>
          </div>
        )}
        {editingUpcoming && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] p-3"
          >
            <p className="text-[11px] font-semibold text-[var(--amber-text)]">
              Editando o agendamento já existente
            </p>
            <p className="mt-1 text-[11px] leading-5 text-[var(--amber-text)]">
              Os dados foram alterados para os do agendamento futuro de{" "}
              {new Date(`${editingUpcoming.data}T12:00:00`).toLocaleDateString("pt-BR")}{" "}
              às {editingUpcoming.horario}. Revise os dados e salve para
              atualizar esse agendamento — nenhum novo agendamento será criado.
            </p>
          </div>
        )}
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
        {!isEditing && (
          <p className="rounded-lg bg-[var(--panel-soft)] p-3 text-[10px] leading-4 text-[var(--muted)]">
            A consulta ficará como “Aguardando confirmação”. É necessário confirmar a consulta antes do início do atendimento.
          </p>
        )}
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
                : "Adicionar à agenda"}
          </button>
        </div>
      </form>
    </div>
  );
}