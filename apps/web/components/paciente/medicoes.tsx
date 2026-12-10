'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Flame,
  HeartPulse,
  Pencil,
  Plus,
  Ruler,
  Save,
  Target,
  Trash2,
  Weight,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  calcularProgressoMeta,
  TIPOS_CONSULTA_LABELS,
  type AppointmentRecord,
  type FormulaGordura,
  type MeasurementCreateInput,
  type MeasurementRecord,
  type MeasurementUpdateInput,
  type PatientRecord,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';
import {
  atualizarMetaPeso,
  buscarPaciente,
  FORMULAS_GORDURA,
  NIVEIS_ATIVIDADE,
  NIVEL_ATIVIDADE_LABELS,
  atualizarMedicao,
  criarMedicao,
  excluirMedicao,
  formatarDataBr,
  hojeLocal,
  listarMedicoes,
  PersonaConfirmacaoRecusada,
  rotuloClassificacaoImc,
  type NivelAtividade,
} from '../../lib/medicoes';

const fmt = (value: number, digits = 0) =>
  value.toLocaleString('pt-BR', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

/** Texto compacto da bioimpedância da medição, ou null sem nenhum valor. */
function bioimpedanciaTexto(medicao: MeasurementRecord): string | null {
  const partes: string[] = [];
  if (medicao.aguaCorporalPct != null) {
    partes.push(`água corporal ${fmt(medicao.aguaCorporalPct, 1)}%`);
  }
  if (medicao.gorduraVisceral != null) {
    partes.push(`gordura visceral ${fmt(medicao.gorduraVisceral)}`);
  }
  if (medicao.massaMuscularKg != null) {
    partes.push(`massa muscular ${fmt(medicao.massaMuscularKg, 1)} kg`);
  }
  return partes.length > 0 ? partes.join(' · ') : null;
}

type FormState = {
  data: string;
  pesoKg: string;
  alturaCm: string;
  cintura: string;
  quadril: string;
  braco: string;
  coxa: string;
  tricipital: string;
  subescapular: string;
  supraIliaca: string;
  abdominal: string;
  /** Só para Jackson & Pollock 7 dobras. */
  peitoral: string;
  axilarMedia: string;
  coxaDobra: string;
  formulaGordura: FormulaGordura;
  aguaCorporalPct: string;
  gorduraVisceral: string;
  massaMuscularKg: string;
  nivelAtividade: NivelAtividade;
  observacao: string;
  consultaId: string;
};

function formVazio(alturaPadrao?: number): FormState {
  return {
    data: hojeLocal(),
    pesoKg: '',
    alturaCm: alturaPadrao ? String(alturaPadrao) : '',
    cintura: '',
    quadril: '',
    braco: '',
    coxa: '',
    tricipital: '',
    subescapular: '',
    supraIliaca: '',
    abdominal: '',
    peitoral: '',
    axilarMedia: '',
    coxaDobra: '',
    formulaGordura: 'jackson_pollock_4',
    aguaCorporalPct: '',
    gorduraVisceral: '',
    massaMuscularKg: '',
    nivelAtividade: 'moderado',
    observacao: '',
    consultaId: '',
  };
}

function formDaMedicao(medicao: MeasurementRecord): FormState {
  const circ = medicao.circunferencias ?? {};
  const dobras = medicao.dobrasCutaneas ?? {};
  return {
    data: medicao.data,
    pesoKg: String(medicao.pesoKg),
    alturaCm: String(medicao.alturaCm),
    cintura: circ.cintura === undefined ? '' : String(circ.cintura),
    quadril: circ.quadril === undefined ? '' : String(circ.quadril),
    braco: circ.braco === undefined ? '' : String(circ.braco),
    coxa: circ.coxa === undefined ? '' : String(circ.coxa),
    tricipital: dobras.tricipital === undefined ? '' : String(dobras.tricipital),
    subescapular:
      dobras.subescapular === undefined ? '' : String(dobras.subescapular),
    supraIliaca:
      dobras.supraIliaca === undefined ? '' : String(dobras.supraIliaca),
    abdominal: dobras.abdominal === undefined ? '' : String(dobras.abdominal),
    peitoral: dobras.peitoral === undefined ? '' : String(dobras.peitoral),
    axilarMedia:
      dobras.axilarMedia === undefined ? '' : String(dobras.axilarMedia),
    coxaDobra: dobras.coxa === undefined ? '' : String(dobras.coxa),
    formulaGordura: medicao.formulaGordura,
    aguaCorporalPct:
      medicao.aguaCorporalPct === null ? '' : String(medicao.aguaCorporalPct),
    gorduraVisceral:
      medicao.gorduraVisceral === null ? '' : String(medicao.gorduraVisceral),
    massaMuscularKg:
      medicao.massaMuscularKg === null ? '' : String(medicao.massaMuscularKg),
    nivelAtividade: medicao.nivelAtividade,
    observacao: medicao.observacao ?? '',
    consultaId: medicao.consultaId ?? '',
  };
}

/** "82,5" ou "82.5" -> 82.5; vazio -> undefined. */
function parseNumero(valor: string): number | undefined {
  const texto = valor.trim().replace(',', '.');
  if (!texto) return undefined;
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : undefined;
}

export default function MedicoesTab({ pacienteId }: { pacienteId: string }) {
  const [medicoes, setMedicoes] = useState<MeasurementRecord[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [agendamentos, setAgendamentos] = useState<AppointmentRecord[]>([]);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => formVazio());
  const [paciente, setPaciente] = useState<PatientRecord | null>(null);
  const [mostrarMetaForm, setMostrarMetaForm] = useState(false);
  const [metaForm, setMetaForm] = useState({ metaPesoKg: '', metaPesoData: '' });
  const [salvandoMeta, setSalvandoMeta] = useState(false);
  /** Ids das medições selecionadas para comparar lado a lado (no máximo 2). */
  const [comparacao, setComparacao] = useState<string[]>([]);

  const carregar = async () => {
    try {
      const lista = await listarMedicoes(pacienteId);
      setMedicoes(lista);
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar medições.',
      );
    } finally {
      setCarregando(false);
    }
  };

  const carregarPaciente = async () => {
    try {
      const registro = await buscarPaciente(pacienteId);
      setPaciente(registro);
      setMetaForm({
        metaPesoKg:
          registro.metaPesoKg === null ? '' : String(registro.metaPesoKg),
        metaPesoData: registro.metaPesoData ?? '',
      });
    } catch {
      // Sem os dados do paciente, a meta fica indisponível; o resto funciona.
      setPaciente(null);
    }
  };

  useEffect(() => {
    void carregar();
    void carregarPaciente();
    apiRequest<{ agendamentos: AppointmentRecord[] }>('/appointments')
      .then((response) => {
        setAgendamentos(
          response.agendamentos.filter(
            (agendamento) => agendamento.pacienteId === pacienteId,
          ),
        );
      })
      .catch(() => {
        // Sem a lista de consultas, o vínculo fica indisponível; o resto funciona.
        setAgendamentos([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacienteId]);

  const ultima = medicoes[0];
  const consultasDisponiveis = agendamentos.filter(
    (agendamento) =>
      agendamento.status !== 'cancelada' ||
      agendamento.id === form.consultaId,
  );

  const abrirNovo = () => {
    setEditandoId(null);
    setForm(formVazio(ultima?.alturaCm));
    setMostrarForm(true);
  };

  const abrirEdicao = (medicao: MeasurementRecord) => {
    setEditandoId(medicao.id);
    setForm(formDaMedicao(medicao));
    setMostrarForm(true);
  };

  const fecharForm = () => {
    setMostrarForm(false);
    setEditandoId(null);
    setForm(formVazio(ultima?.alturaCm));
  };

  const salvar = async () => {
    const pesoKg = parseNumero(form.pesoKg);
    const alturaCm = parseNumero(form.alturaCm);
    if (!form.data || pesoKg === undefined || alturaCm === undefined) {
      toast.error('Informe a data, o peso e a altura da medição.');
      return;
    }
    const circunferencias = {
      cintura: parseNumero(form.cintura),
      quadril: parseNumero(form.quadril),
      braco: parseNumero(form.braco),
      coxa: parseNumero(form.coxa),
    };
    const dobrasCutaneas = {
      tricipital: parseNumero(form.tricipital),
      subescapular: parseNumero(form.subescapular),
      supraIliaca: parseNumero(form.supraIliaca),
      abdominal: parseNumero(form.abdominal),
      peitoral: parseNumero(form.peitoral),
      axilarMedia: parseNumero(form.axilarMedia),
      coxa: parseNumero(form.coxaDobra),
    };
    const entrada: MeasurementCreateInput = {
      data: form.data,
      pesoKg,
      alturaCm,
      circunferencias,
      dobrasCutaneas,
      nivelAtividade: form.nivelAtividade,
      formulaGordura: form.formulaGordura,
      aguaCorporalPct: parseNumero(form.aguaCorporalPct),
      gorduraVisceral: parseNumero(form.gorduraVisceral),
      massaMuscularKg: parseNumero(form.massaMuscularKg),
      observacao: form.observacao.trim() || undefined,
      consultaId: form.consultaId || undefined,
    };
    setSalvando(true);
    try {
      if (editandoId) {
        await atualizarMedicao(
          editandoId,
          entrada as MeasurementUpdateInput,
        );
        toast.success('Medição atualizada.');
      } else {
        await criarMedicao(pacienteId, entrada);
        toast.success('Medição registrada.');
      }
      fecharForm();
      await carregar();
    } catch (reason) {
      // Recusa da confirmação dupla em persona: nada foi feito, sem erro.
      if (reason instanceof PersonaConfirmacaoRecusada) return;
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao salvar medição.',
      );
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (medicaoId: string) => {
    if (confirmandoExclusao !== medicaoId) {
      setConfirmandoExclusao(medicaoId);
      return;
    }
    setConfirmandoExclusao(null);
    try {
      await excluirMedicao(medicaoId);
      toast.success('Medição excluída.');
      setComparacao((selecionadas) =>
        selecionadas.filter((id) => id !== medicaoId),
      );
      await carregar();
    } catch (reason) {
      if (reason instanceof PersonaConfirmacaoRecusada) return;
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao excluir medição.',
      );
    }
  };

  const salvarMeta = async () => {
    const metaPesoKg = parseNumero(metaForm.metaPesoKg);
    if (metaPesoKg === undefined) {
      toast.error('Informe o peso da meta.');
      return;
    }
    setSalvandoMeta(true);
    try {
      const registro = await atualizarMetaPeso(pacienteId, {
        metaPesoKg,
        metaPesoData: metaForm.metaPesoData || undefined,
      });
      setPaciente(registro);
      setMostrarMetaForm(false);
      toast.success('Meta de peso salva.');
    } catch (reason) {
      if (reason instanceof PersonaConfirmacaoRecusada) return;
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao salvar a meta.',
      );
    } finally {
      setSalvandoMeta(false);
    }
  };

  const alternarComparacao = (medicaoId: string) => {
    setComparacao((selecionadas) => {
      if (selecionadas.includes(medicaoId)) {
        return selecionadas.filter((id) => id !== medicaoId);
      }
      if (selecionadas.length >= 2) return selecionadas;
      return [...selecionadas, medicaoId];
    });
  };

  const variacaoPeso = useMemo(() => {
    if (medicoes.length < 2) return null;
    const primeira = medicoes[medicoes.length - 1];
    const ultimaMedicao = medicoes[0];
    if (!primeira || !ultimaMedicao) return null;
    return ultimaMedicao.pesoKg - primeira.pesoKg;
  }, [medicoes]);

  /** Progresso da meta: da primeira medição até a meta, com o peso atual no meio. */
  const progressoMeta = useMemo(() => {
    const primeira = medicoes[medicoes.length - 1];
    const ultimaMedicao = medicoes[0];
    return calcularProgressoMeta(
      primeira?.pesoKg ?? null,
      ultimaMedicao?.pesoKg ?? null,
      paciente?.metaPesoKg ?? null,
    );
  }, [medicoes, paciente]);

  /** Dias que faltam para a data-alvo da meta (null sem data definida). */
  const diasParaMeta = useMemo(() => {
    if (!paciente?.metaPesoData) return null;
    const hoje = new Date(hojeLocal().replaceAll('-', '/'));
    const alvo = new Date(paciente.metaPesoData.replaceAll('-', '/'));
    if (Number.isNaN(alvo.getTime())) return null;
    return Math.round((alvo.getTime() - hoje.getTime()) / 86_400_000);
  }, [paciente]);

  /** As duas medições selecionadas, da mais antiga para a mais recente. */
  const comparadas = useMemo(() => {
    if (comparacao.length !== 2) return null;
    const selecionadas = medicoes.filter((medicao) =>
      comparacao.includes(medicao.id),
    );
    if (selecionadas.length !== 2) return null;
    return [...selecionadas].sort((a, b) => a.data.localeCompare(b.data));
  }, [medicoes, comparacao]);

  return (
    <div className="space-y-5">
      {carregando ? (
        <div className="panel p-4 text-[12px] text-[var(--muted)]">
          Carregando medições…
        </div>
      ) : ultima ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            icon={Weight}
            label="Peso"
            value={`${fmt(ultima.pesoKg, 1)} kg`}
            detail={`Última medição em ${formatarDataBr(ultima.data)}`}
          />
          <Stat
            icon={Activity}
            label="IMC calculado"
            value={fmt(ultima.imc, 1)}
            detail={rotuloClassificacaoImc(ultima.classificacaoImc)}
            destaque={
              ultima.classificacaoImc === 'eutrofico' ? 'bom' : 'atencao'
            }
          />
          <Stat
            icon={HeartPulse}
            label="Relação cintura/quadril"
            value={ultima.rcq === null ? '—' : fmt(ultima.rcq, 2)}
            detail={
              ultima.rcq === null
                ? 'Informe cintura e quadril'
                : 'Indicador de triagem, não diagnóstico'
            }
          />
          <Stat
            icon={Flame}
            label="Gasto energético estimado"
            value={`${fmt(ultima.getKcal)} kcal`}
            detail={`TMB ${fmt(ultima.tmbKcal)} kcal · ${NIVEL_ATIVIDADE_LABELS[ultima.nivelAtividade]}`}
          />
        </div>
      ) : (
        <div className="panel p-4">
          <div className="text-[12px] font-semibold">
            Nenhuma medição registrada
          </div>
          <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
            Registre a primeira avaliação para acompanhar a evolução do
            paciente. Peso, altura e nível de atividade são obrigatórios; o
            sistema calcula IMC, relação cintura/quadril, % de gordura, TMB e
            gasto energético.
          </p>
        </div>
      )}

      {ultima && bioimpedanciaTexto(ultima) && (
        <p className="-mt-2 text-[11px] text-[var(--muted)]">
          Bioimpedância da última medição: {bioimpedanciaTexto(ultima)}
        </p>
      )}

      <section className="panel p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-bold">
              <Target size={14} className="text-[var(--green-text)]" />
              Meta de peso
            </div>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              O progresso é medido da primeira medição até a meta.
            </p>
          </div>
          {!mostrarMetaForm && (
            <button
              onClick={() => setMostrarMetaForm(true)}
              className="btn-secondary shrink-0"
            >
              {paciente?.metaPesoKg === null || paciente?.metaPesoKg === undefined
                ? 'Definir meta'
                : 'Editar meta'}
            </button>
          )}
        </div>

        {mostrarMetaForm ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Campo
                label="Peso da meta"
                unit="kg"
                value={metaForm.metaPesoKg}
                onChange={(value) =>
                  setMetaForm({ ...metaForm, metaPesoKg: value })
                }
                step="0.1"
              />
              <Campo
                label="Data-alvo (opcional)"
                type="date"
                value={metaForm.metaPesoData}
                onChange={(value) =>
                  setMetaForm({ ...metaForm, metaPesoData: value })
                }
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setMostrarMetaForm(false)}
                className="btn-secondary"
                disabled={salvandoMeta}
              >
                <X size={14} /> Cancelar
              </button>
              <button
                onClick={() => void salvarMeta()}
                className="btn-primary"
                disabled={salvandoMeta}
              >
                <Save size={14} />
                {salvandoMeta ? 'Salvando…' : 'Salvar meta'}
              </button>
            </div>
          </div>
        ) : paciente?.metaPesoKg === null ||
          paciente?.metaPesoKg === undefined ? (
          <p className="text-[11px] leading-5 text-[var(--muted)]">
            Nenhuma meta de peso definida para este paciente.
          </p>
        ) : progressoMeta === null ? (
          <p className="text-[11px] leading-5 text-[var(--muted)]">
            Meta: {fmt(paciente.metaPesoKg, 1)} kg
            {paciente.metaPesoData
              ? ` até ${formatarDataBr(paciente.metaPesoData)}`
              : ''}
            . Registre ao menos duas medições para acompanhar o progresso.
          </p>
        ) : (
          <div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px]">
              <span>
                Meta: <strong>{fmt(paciente.metaPesoKg, 1)} kg</strong>
              </span>
              <span>
                Atual: <strong>{fmt(medicoes[0]?.pesoKg ?? 0, 1)} kg</strong>
              </span>
              <span>
                Faltam:{' '}
                <strong>{fmt(progressoMeta.restanteKg, 1)} kg</strong>
              </span>
              {paciente.metaPesoData && diasParaMeta !== null && (
                <span>
                  {diasParaMeta < 0
                    ? `Data-alvo passou há ${fmt(-diasParaMeta)} dia${-diasParaMeta === 1 ? '' : 's'}`
                    : diasParaMeta === 0
                      ? 'Data-alvo é hoje'
                      : `Faltam ${fmt(diasParaMeta)} dia${diasParaMeta === 1 ? '' : 's'} para a data-alvo`}
                </span>
              )}
            </div>
            <div
              className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--panel-soft)]"
              role="progressbar"
              aria-valuenow={Math.round(progressoMeta.progressoPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progresso da meta de peso"
            >
              <div
                className="h-full rounded-full bg-[var(--green)]"
                style={{ width: `${progressoMeta.progressoPct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              {fmt(progressoMeta.progressoPct, 0)}% da meta
              {progressoMeta.progressoPct >= 100 ? ' — meta atingida!' : ''}
            </p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1fr]">
        <section className="panel p-4">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[12px] font-bold">
                <Ruler size={14} className="text-[var(--green-text)]" />
                {editandoId ? 'Editar medição' : 'Nova medição'}
              </div>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                {editandoId
                  ? 'Corrija os valores; os indicadores são recalculados.'
                  : 'Os indicadores são calculados automaticamente ao salvar.'}
              </p>
            </div>
            {!mostrarForm && (
              <button onClick={abrirNovo} className="btn-primary shrink-0">
                <Plus size={14} /> Nova medição
              </button>
            )}
          </div>

          {mostrarForm ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Campo
                  label="Data"
                  type="date"
                  value={form.data}
                  onChange={(value) => setForm({ ...form, data: value })}
                />
                <Campo
                  label="Nível de atividade"
                  type="select"
                  value={form.nivelAtividade}
                  onChange={(value) =>
                    setForm({
                      ...form,
                      nivelAtividade: value as NivelAtividade,
                    })
                  }
                  opcoes={NIVEIS_ATIVIDADE.map(([valor, rotulo]) => ({
                    valor,
                    rotulo,
                  }))}
                />
                <Campo
                  label="Peso"
                  unit="kg"
                  value={form.pesoKg}
                  onChange={(value) => setForm({ ...form, pesoKg: value })}
                  step="0.1"
                />
                <Campo
                  label="Altura"
                  unit="cm"
                  value={form.alturaCm}
                  onChange={(value) => setForm({ ...form, alturaCm: value })}
                />
                <Campo
                  label="Cintura"
                  unit="cm"
                  value={form.cintura}
                  onChange={(value) => setForm({ ...form, cintura: value })}
                  step="0.1"
                />
                <Campo
                  label="Quadril"
                  unit="cm"
                  value={form.quadril}
                  onChange={(value) => setForm({ ...form, quadril: value })}
                  step="0.1"
                />
                <Campo
                  label="Braço"
                  unit="cm"
                  value={form.braco}
                  onChange={(value) => setForm({ ...form, braco: value })}
                  step="0.1"
                />
                <Campo
                  label="Coxa"
                  unit="cm"
                  value={form.coxa}
                  onChange={(value) => setForm({ ...form, coxa: value })}
                  step="0.1"
                />
              </div>

              <Campo
                label="Fórmula de gordura corporal"
                type="select"
                value={form.formulaGordura}
                onChange={(value) =>
                  setForm({
                    ...form,
                    formulaGordura: value as FormulaGordura,
                  })
                }
                opcoes={FORMULAS_GORDURA.map(({ valor, rotulo }) => ({
                  valor,
                  rotulo,
                }))}
              />

              <div>
                <div className="mb-2 text-[11px] font-bold">
                  Dobras cutâneas
                  <span className="ml-1 font-medium text-[var(--muted)]">
                    (mm — as 4 são necessárias para o % de gordura
                    {form.formulaGordura === 'jackson_pollock_7'
                      ? '; a de 7 dobras exige também peitoral, axilar média e coxa'
                      : ''}
                    )
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Campo
                    label="Tricipital"
                    unit="mm"
                    value={form.tricipital}
                    onChange={(value) =>
                      setForm({ ...form, tricipital: value })
                    }
                  />
                  <Campo
                    label="Subescapular"
                    unit="mm"
                    value={form.subescapular}
                    onChange={(value) =>
                      setForm({ ...form, subescapular: value })
                    }
                  />
                  <Campo
                    label="Supra-ilíaca"
                    unit="mm"
                    value={form.supraIliaca}
                    onChange={(value) =>
                      setForm({ ...form, supraIliaca: value })
                    }
                  />
                  <Campo
                    label="Abdominal"
                    unit="mm"
                    value={form.abdominal}
                    onChange={(value) =>
                      setForm({ ...form, abdominal: value })
                    }
                  />
                  {form.formulaGordura === 'jackson_pollock_7' && (
                    <>
                      <Campo
                        label="Peitoral"
                        unit="mm"
                        value={form.peitoral}
                        onChange={(value) =>
                          setForm({ ...form, peitoral: value })
                        }
                      />
                      <Campo
                        label="Axilar média"
                        unit="mm"
                        value={form.axilarMedia}
                        onChange={(value) =>
                          setForm({ ...form, axilarMedia: value })
                        }
                      />
                      <Campo
                        label="Coxa"
                        unit="mm"
                        value={form.coxaDobra}
                        onChange={(value) =>
                          setForm({ ...form, coxaDobra: value })
                        }
                      />
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-bold">
                  Bioimpedância
                  <span className="ml-1 font-medium text-[var(--muted)]">
                    (opcional — valores do aparelho)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Campo
                    label="Água corporal"
                    unit="%"
                    value={form.aguaCorporalPct}
                    onChange={(value) =>
                      setForm({ ...form, aguaCorporalPct: value })
                    }
                    step="0.1"
                  />
                  <Campo
                    label="Gordura visceral"
                    value={form.gorduraVisceral}
                    onChange={(value) =>
                      setForm({ ...form, gorduraVisceral: value })
                    }
                    step="0.1"
                  />
                  <Campo
                    label="Massa muscular"
                    unit="kg"
                    value={form.massaMuscularKg}
                    onChange={(value) =>
                      setForm({ ...form, massaMuscularKg: value })
                    }
                    step="0.1"
                  />
                </div>
              </div>

              <Campo
                label="Consulta vinculada (opcional)"
                type="select"
                value={form.consultaId}
                onChange={(value) =>
                  setForm({ ...form, consultaId: value })
                }
                opcoes={[
                  { valor: '', rotulo: 'Sem vínculo com consulta' },
                  ...consultasDisponiveis.map((agendamento) => ({
                    valor: agendamento.id,
                    rotulo: `${formatarDataBr(agendamento.data)} ${agendamento.horario} — ${TIPOS_CONSULTA_LABELS[agendamento.tipoConsulta]}`,
                  })),
                ]}
              />

              <label className="block text-[11px] text-[var(--ink-soft)]">
                Observações
                <textarea
                  value={form.observacao}
                  onChange={(event) =>
                    setForm({ ...form, observacao: event.target.value })
                  }
                  rows={2}
                  maxLength={500}
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  onClick={fecharForm}
                  className="btn-secondary"
                  disabled={salvando}
                >
                  <X size={14} /> Cancelar
                </button>
                <button
                  onClick={() => void salvar()}
                  className="btn-primary"
                  disabled={salvando}
                >
                  <Save size={14} />
                  {salvando ? 'Salvando…' : 'Salvar medição'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[11px] leading-5 text-[var(--muted)]">
              A altura é preenchida com a última registrada e pode ser
              corrigida. A data não pode ser futura. O % de gordura usa a
              fórmula escolhida no formulário; sem as dobras exigidas, o
              campo fica vazio. A bioimpedância é informada pelo aparelho e
              não altera os cálculos.
            </p>
          )}
        </section>

        <section className="panel p-4">
          <div className="mb-1 flex items-center gap-2 text-[12px] font-bold">
            <Activity size={14} className="text-[var(--green-text)]" />
            Evolução de peso e IMC
          </div>
          <p className="mb-4 text-[11px] text-[var(--muted)]">
            {variacaoPeso === null
              ? 'Registre ao menos duas medições para ver a evolução.'
              : `Variação desde a primeira medição: ${variacaoPeso.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' })} kg`}
          </p>
          <GraficoEvolucao medicoes={medicoes} />
        </section>
      </div>

      <section className="panel p-4">
        <div className="mb-3 text-[12px] font-bold">
          Histórico de medições
        </div>
        {medicoes.length === 0 ? (
          <p className="text-[11px] text-[var(--muted)]">
            Nenhuma medição registrada para este paciente.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[11px]">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                  <th className="py-2 pr-2 font-medium">
                    <span className="sr-only">Comparar</span>
                  </th>
                  <th className="py-2 pr-2 font-medium">Data</th>
                  <th className="py-2 pr-2 font-medium">Peso</th>
                  <th className="py-2 pr-2 font-medium">IMC</th>
                  <th className="py-2 pr-2 font-medium">Cintura</th>
                  <th className="py-2 pr-2 font-medium">% gordura</th>
                  <th className="py-2 pr-2 font-medium">TMB / GET</th>
                  <th className="py-2 pr-2 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {medicoes.map((medicao) => (
                  <tr
                    key={medicao.id}
                    className="border-b border-[var(--line)] last:border-0"
                  >
                    <td className="py-2 pr-2">
                      <input
                        type="checkbox"
                        checked={comparacao.includes(medicao.id)}
                        disabled={
                          !comparacao.includes(medicao.id) &&
                          comparacao.length >= 2
                        }
                        onChange={() => alternarComparacao(medicao.id)}
                        aria-label={`Comparar medição de ${formatarDataBr(medicao.data)}`}
                        title="Comparar com outra medição"
                        className="h-3.5 w-3.5 accent-[var(--green)]"
                      />
                    </td>
                    <td className="py-2 pr-2 font-semibold">
                      {formatarDataBr(medicao.data)}
                    </td>
                    <td className="py-2 pr-2">{fmt(medicao.pesoKg, 1)} kg</td>
                    <td className="py-2 pr-2">
                      {fmt(medicao.imc, 1)} ·{' '}
                      {rotuloClassificacaoImc(medicao.classificacaoImc)}
                    </td>
                    <td className="py-2 pr-2">
                      {medicao.circunferencias?.cintura === undefined
                        ? '—'
                        : `${fmt(medicao.circunferencias.cintura, 1)} cm`}
                    </td>
                    <td className="py-2 pr-2">
                      {medicao.percentualGordura === null
                        ? '—'
                        : `${fmt(medicao.percentualGordura, 1)} %`}
                    </td>
                    <td className="py-2 pr-2">
                      {fmt(medicao.tmbKcal)} / {fmt(medicao.getKcal)} kcal
                    </td>
                    <td className="py-2 pr-2">
                      <span className="flex gap-1">
                        <button
                          onClick={() => abrirEdicao(medicao)}
                          className="rounded-md border border-[var(--line)] p-1.5 text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
                          title="Editar medição"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => void excluir(medicao.id)}
                          className={`rounded-md border p-1.5 ${
                            confirmandoExclusao === medicao.id
                              ? 'border-[var(--red)] bg-[var(--red-soft)] text-[var(--red-text)]'
                              : 'border-[var(--line)] text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]'
                          }`}
                          title={
                            confirmandoExclusao === medicao.id
                              ? 'Clique novamente para confirmar a exclusão'
                              : 'Excluir medição'
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {comparacao.length === 1 && (
        <p className="text-[11px] text-[var(--muted)]">
          Selecione mais uma medição no histórico para comparar lado a lado.
        </p>
      )}

      {comparadas && (
        <ComparacaoLadoALado
          anterior={comparadas[0] as MeasurementRecord}
          recente={comparadas[1] as MeasurementRecord}
          onFechar={() => setComparacao([])}
        />
      )}
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  detail,
  destaque,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  detail: string;
  destaque?: 'bom' | 'atencao';
}) {
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[10px] font-medium text-[var(--muted)]">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
          <Icon size={15} />
        </span>
      </div>
      <div className="text-[23px] font-bold tracking-[-.6px]">{value}</div>
      <div
        className={`mt-2 text-[10px] leading-4 ${
          destaque === 'bom'
            ? 'text-[var(--green-text)]'
            : destaque === 'atencao'
              ? 'text-[var(--amber-text)]'
              : 'text-[var(--muted)]'
        }`}
      >
        {detail}
      </div>
    </div>
  );
}

function Campo({
  label,
  value,
  onChange,
  unit,
  step,
  type = 'number',
  opcoes,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  step?: string;
  type?: 'number' | 'date' | 'select';
  opcoes?: { valor: string; rotulo: string }[];
}) {
  return (
    <label className="block text-[11px] text-[var(--ink-soft)]">
      {label}
      {type === 'select' ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
        >
          {(opcoes ?? []).map((opcao) => (
            <option key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </option>
          ))}
        </select>
      ) : (
        <span className="mt-1.5 flex items-center rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5">
          <input
            type={type}
            value={value}
            min={type === 'number' ? 0 : undefined}
            step={step}
            onChange={(event) => onChange(event.target.value)}
            className="w-full bg-transparent text-[11px] text-[var(--ink-soft)] outline-none"
          />
          {unit && (
            <span className="ml-2 shrink-0 text-[10px] text-[var(--muted)]">
              {unit}
            </span>
          )}
        </span>
      )}
    </label>
  );
}

/** Peso (verde) e IMC (âmbar) ao longo do tempo, cada um na sua escala. */
function GraficoEvolucao({ medicoes }: { medicoes: MeasurementRecord[] }) {
  const dados = useMemo(
    () => [...medicoes].sort((a, b) => a.data.localeCompare(b.data)),
    [medicoes],
  );

  if (dados.length < 2) {
    return (
      <p className="text-[11px] text-[var(--muted)]">
        O gráfico aparece quando houver ao menos duas medições.
      </p>
    );
  }

  const largura = 560;
  const altura = 170;
  const margemEsquerda = 40;
  const margemDireita = 40;
  const margemTopo = 10;
  const margemBase = 22;
  const pesos = dados.map((medicao) => medicao.pesoKg);
  const imcs = dados.map((medicao) => medicao.imc);

  const escala = (valores: number[]) => {
    const min = Math.min(...valores);
    const max = Math.max(...valores);
    const folga = (max - min || 1) * 0.15;
    const piso = min - folga;
    const teto = max + folga;
    return {
      min: piso,
      max: teto,
      y: (valor: number) =>
        margemTopo +
        (1 - (valor - piso) / (teto - piso)) * (altura - margemTopo - margemBase),
    };
  };

  const escalaPeso = escala(pesos);
  const escalaImc = escala(imcs);
  const x = (indice: number) =>
    margemEsquerda +
    (indice / (dados.length - 1)) * (largura - margemEsquerda - margemDireita);

  const pontos = (
    valores: number[],
    escalaY: { y: (valor: number) => number },
  ) =>
    dados.map((_, indice) => `${x(indice)},${escalaY.y(valores[indice] ?? 0)}`).join(' ');

  return (
    <div>
      <svg
        viewBox={`0 0 ${largura} ${altura}`}
        className="w-full"
        role="img"
        aria-label="Evolução de peso e IMC ao longo do tempo"
      >
        <polyline
          points={pontos(pesos, escalaPeso)}
          fill="none"
          stroke="#287653"
          strokeWidth="2"
        />
        <polyline
          points={pontos(imcs, escalaImc)}
          fill="none"
          stroke="#b7791f"
          strokeWidth="2"
        />
        {dados.map((medicao, indice) => (
          <g key={medicao.id}>
            <circle
              cx={x(indice)}
              cy={escalaPeso.y(medicao.pesoKg)}
              r="3.5"
              fill="#287653"
            />
            <circle
              cx={x(indice)}
              cy={escalaImc.y(medicao.imc)}
              r="3.5"
              fill="#b7791f"
            />
            <text
              x={x(indice)}
              y={altura - 6}
              textAnchor="middle"
              fontSize="9"
              fill="#849188"
            >
              {formatarDataBr(medicao.data).slice(0, 5)}
            </text>
          </g>
        ))}
        <text x={4} y={margemTopo + 4} fontSize="9" fill="#287653">
          {fmt(Math.max(...pesos), 1)} kg
        </text>
        <text
          x={largura - 4}
          y={margemTopo + 4}
          textAnchor="end"
          fontSize="9"
          fill="#b7791f"
        >
          IMC {fmt(Math.max(...imcs), 1)}
        </text>
      </svg>
      <div className="mt-2 flex gap-4 text-[10px] text-[var(--muted)]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-[var(--green)]" />
          Peso (kg)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-[#b7791f]" />
          IMC
        </span>
        <span>
          Último: {fmt(dados[dados.length - 1]?.pesoKg ?? 0, 1)} kg · IMC{' '}
          {fmt(dados[dados.length - 1]?.imc ?? 0, 1)}
        </span>
      </div>
    </div>
  );
}

/** Comparação lado a lado de duas medições, com a variação entre elas. */
function ComparacaoLadoALado({
  anterior,
  recente,
  onFechar,
}: {
  anterior: MeasurementRecord;
  recente: MeasurementRecord;
  onFechar: () => void;
}) {
  const linhas: {
    rotulo: string;
    anterior: number | null;
    recente: number | null;
    digitos: number;
    unidade: string;
  }[] = [
    { rotulo: 'Peso', anterior: anterior.pesoKg, recente: recente.pesoKg, digitos: 1, unidade: 'kg' },
    { rotulo: 'IMC', anterior: anterior.imc, recente: recente.imc, digitos: 1, unidade: '' },
    { rotulo: '% de gordura', anterior: anterior.percentualGordura, recente: recente.percentualGordura, digitos: 1, unidade: '%' },
    { rotulo: 'Relação cintura/quadril', anterior: anterior.rcq, recente: recente.rcq, digitos: 2, unidade: '' },
    { rotulo: 'Cintura', anterior: anterior.circunferencias?.cintura ?? null, recente: recente.circunferencias?.cintura ?? null, digitos: 1, unidade: 'cm' },
    { rotulo: 'Quadril', anterior: anterior.circunferencias?.quadril ?? null, recente: recente.circunferencias?.quadril ?? null, digitos: 1, unidade: 'cm' },
    { rotulo: 'Massa magra', anterior: anterior.massaMagraKg, recente: recente.massaMagraKg, digitos: 1, unidade: 'kg' },
    { rotulo: 'Massa gorda', anterior: anterior.massaGordaKg, recente: recente.massaGordaKg, digitos: 1, unidade: 'kg' },
    { rotulo: 'TMB', anterior: anterior.tmbKcal, recente: recente.tmbKcal, digitos: 0, unidade: 'kcal' },
    { rotulo: 'GET', anterior: anterior.getKcal, recente: recente.getKcal, digitos: 0, unidade: 'kcal' },
    { rotulo: 'Água corporal', anterior: anterior.aguaCorporalPct, recente: recente.aguaCorporalPct, digitos: 1, unidade: '%' },
    { rotulo: 'Gordura visceral', anterior: anterior.gorduraVisceral, recente: recente.gorduraVisceral, digitos: 0, unidade: '' },
    { rotulo: 'Massa muscular', anterior: anterior.massaMuscularKg, recente: recente.massaMuscularKg, digitos: 1, unidade: 'kg' },
  ];

  const formatar = (valor: number | null, digitos: number, unidade: string) =>
    valor === null ? '—' : `${fmt(valor, digitos)}${unidade ? ` ${unidade}` : ''}`;

  const variacao = (linha: (typeof linhas)[number]) => {
    if (linha.anterior === null || linha.recente === null) return '—';
    const delta = linha.recente - linha.anterior;
    return `${delta.toLocaleString('pt-BR', { minimumFractionDigits: linha.digitos, maximumFractionDigits: linha.digitos, signDisplay: 'always' })}${linha.unidade ? ` ${linha.unidade}` : ''}`;
  };

  return (
    <section className="panel p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-[12px] font-bold">
          <ArrowLeftRight size={14} className="text-[var(--green-text)]" />
          Comparação de medições
        </div>
        <button onClick={onFechar} className="btn-secondary shrink-0">
          <X size={14} /> Limpar comparação
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-[11px]">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--muted)]">
              <th className="py-2 pr-2 font-medium">Indicador</th>
              <th className="py-2 pr-2 font-medium">
                {formatarDataBr(anterior.data)}
              </th>
              <th className="py-2 pr-2 font-medium">
                {formatarDataBr(recente.data)}
              </th>
              <th className="py-2 pr-2 font-medium">Variação</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr
                key={linha.rotulo}
                className="border-b border-[var(--line)] last:border-0"
              >
                <td className="py-2 pr-2 font-semibold">{linha.rotulo}</td>
                <td className="py-2 pr-2">
                  {formatar(linha.anterior, linha.digitos, linha.unidade)}
                </td>
                <td className="py-2 pr-2">
                  {formatar(linha.recente, linha.digitos, linha.unidade)}
                </td>
                <td className="py-2 pr-2">{variacao(linha)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
