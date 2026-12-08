'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Flame,
  HeartPulse,
  Pencil,
  Plus,
  Ruler,
  Save,
  Trash2,
  Weight,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  TIPOS_CONSULTA_LABELS,
  type AppointmentRecord,
  type MeasurementCreateInput,
  type MeasurementRecord,
  type MeasurementUpdateInput,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';
import {
  NIVEIS_ATIVIDADE,
  NIVEL_ATIVIDADE_LABELS,
  atualizarMedicao,
  criarMedicao,
  excluirMedicao,
  formatarDataBr,
  hojeLocal,
  listarMedicoes,
  rotuloClassificacaoImc,
  type NivelAtividade,
} from '../../lib/medicoes';

const fmt = (value: number, digits = 0) =>
  value.toLocaleString('pt-BR', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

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

  useEffect(() => {
    void carregar();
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
    };
    const entrada: MeasurementCreateInput = {
      data: form.data,
      pesoKg,
      alturaCm,
      circunferencias,
      dobrasCutaneas,
      nivelAtividade: form.nivelAtividade,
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
      await carregar();
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao excluir medição.',
      );
    }
  };

  const variacaoPeso = useMemo(() => {
    if (medicoes.length < 2) return null;
    const primeira = medicoes[medicoes.length - 1];
    const ultimaMedicao = medicoes[0];
    if (!primeira || !ultimaMedicao) return null;
    return ultimaMedicao.pesoKg - primeira.pesoKg;
  }, [medicoes]);

  return (
    <div className="space-y-5">
      {carregando ? (
        <div className="panel p-4 text-[12px] text-[#849188]">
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
          <p className="mt-1 text-[11px] leading-5 text-[#849188]">
            Registre a primeira avaliação para acompanhar a evolução do
            paciente. Peso, altura e nível de atividade são obrigatórios; o
            sistema calcula IMC, relação cintura/quadril, % de gordura, TMB e
            gasto energético.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1fr]">
        <section className="panel p-4">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[12px] font-bold">
                <Ruler size={14} className="text-[#4d8b61]" />
                {editandoId ? 'Editar medição' : 'Nova medição'}
              </div>
              <p className="mt-1 text-[11px] text-[#87948b]">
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

              <div>
                <div className="mb-2 text-[11px] font-bold">
                  Dobras cutâneas
                  <span className="ml-1 font-medium text-[#87948b]">
                    (mm — as 4 são necessárias para o % de gordura)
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

              <label className="block text-[11px] text-[#53665a]">
                Observações
                <textarea
                  value={form.observacao}
                  onChange={(event) =>
                    setForm({ ...form, observacao: event.target.value })
                  }
                  rows={2}
                  maxLength={500}
                  className="mt-1.5 w-full rounded-lg border border-[#e3eae4] bg-white px-3 py-2.5 text-[11px] text-[#53665a]"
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
            <p className="text-[11px] leading-5 text-[#849188]">
              A altura é preenchida com a última registrada e pode ser
              corrigida. A data não pode ser futura. O % de gordura usa as 4
              dobras (Jackson &amp; Pollock); sem elas, o campo fica vazio.
            </p>
          )}
        </section>

        <section className="panel p-4">
          <div className="mb-1 flex items-center gap-2 text-[12px] font-bold">
            <Activity size={14} className="text-[#4d8b61]" />
            Evolução de peso e IMC
          </div>
          <p className="mb-4 text-[11px] text-[#87948b]">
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
          <p className="text-[11px] text-[#849188]">
            Nenhuma medição registrada para este paciente.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[11px]">
              <thead>
                <tr className="border-b border-[#e8eee8] text-[#849188]">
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
                    className="border-b border-[#f0f5f0] last:border-0"
                  >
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
                          className="rounded-md border border-[#e3eae4] p-1.5 text-[#53665a] hover:bg-[#f6f9f6]"
                          title="Editar medição"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => void excluir(medicao.id)}
                          className={`rounded-md border p-1.5 ${
                            confirmandoExclusao === medicao.id
                              ? 'border-[#c0564e] bg-[#fbeeee] text-[#a03d34]'
                              : 'border-[#e3eae4] text-[#53665a] hover:bg-[#f6f9f6]'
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
        <span className="text-[10px] font-medium text-[#849188]">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#eff6f0] text-[#4d8b61]">
          <Icon size={15} />
        </span>
      </div>
      <div className="text-[23px] font-bold tracking-[-.6px]">{value}</div>
      <div
        className={`mt-2 text-[10px] leading-4 ${
          destaque === 'bom'
            ? 'text-[#287653]'
            : destaque === 'atencao'
              ? 'text-[#a35c35]'
              : 'text-[#6d8e76]'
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
    <label className="block text-[11px] text-[#53665a]">
      {label}
      {type === 'select' ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1.5 w-full rounded-lg border border-[#e3eae4] bg-white px-3 py-2.5 text-[11px] text-[#53665a]"
        >
          {(opcoes ?? []).map((opcao) => (
            <option key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </option>
          ))}
        </select>
      ) : (
        <span className="mt-1.5 flex items-center rounded-lg border border-[#e3eae4] bg-white px-3 py-2.5">
          <input
            type={type}
            value={value}
            min={type === 'number' ? 0 : undefined}
            step={step}
            onChange={(event) => onChange(event.target.value)}
            className="w-full bg-transparent text-[11px] text-[#53665a] outline-none"
          />
          {unit && (
            <span className="ml-2 shrink-0 text-[10px] text-[#849188]">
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
      <p className="text-[11px] text-[#849188]">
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
      <div className="mt-2 flex gap-4 text-[10px] text-[#849188]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-[#287653]" />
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
