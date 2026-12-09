'use client';

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock3,
  Copy,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import type {
  PlanoModeloPage,
  PlanoPacientePage,
  PlanoPacienteRecord,
  PlanoPacienteResumo,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { FormsPlanoPaciente } from "./forms-plano-paciente";

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("pt-BR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

const formatarData = (value: string | Date) =>
  new Date(value).toLocaleDateString("pt-BR");

export function PlanosPacienteTab({ pacienteId }: { pacienteId: string }) {
  const [planos, setPlanos] = useState<PlanoPacienteRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [selecionado, setSelecionado] = useState<PlanoPacienteRecord | null>(null);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState<PlanoPacienteRecord | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [excluirArmado, setExcluirArmado] = useState<string | null>(null);

  const carregar = useCallback(async (): Promise<PlanoPacienteRecord[]> => {
    setLoading(true);
    try {
      const response = await apiRequest<{ planos: PlanoPacientePage }>(
        `/patients/${pacienteId}/plans`
      );
      setPlanos(response.planos.items);
      return response.planos.items;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao buscar planos.");
      return [];
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function fecharFormulario() {
    setCriando(false);
    setEditando(null);
  }

  function aoSalvar(plano: PlanoPacienteRecord) {
    setPlanos((current) => {
      const existe = current.some((item) => item.id === plano.id);
      return existe
        ? current.map((item) => (item.id === plano.id ? plano : item))
        : [plano, ...current];
    });
    if (selecionado?.id === plano.id) setSelecionado(plano);
  }

  async function duplicar(plano: PlanoPacienteRecord) {
    try {
      const response = await apiRequest<{ plano: PlanoPacienteRecord }>(
        `/plans/${plano.id}/duplicate`,
        { method: "POST" }
      );
      setPlanos((current) => [response.plano, ...current]);
      toast.success(`Cópia de "${plano.nome}" criada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao duplicar plano.");
    }
  }

  async function excluir(plano: PlanoPacienteRecord) {
    if (excluirArmado !== plano.id) {
      setExcluirArmado(plano.id);
      return;
    }
    try {
      await apiRequest<{ status: string }>(`/plans/${plano.id}`, {
        method: "DELETE",
      });
      setPlanos((current) => current.filter((item) => item.id !== plano.id));
      if (selecionado?.id === plano.id) setSelecionado(null);
      setExcluirArmado(null);
      toast.success(`Plano "${plano.nome}" removido.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao remover plano.");
    }
  }

  if (criando) {
    return (
      <FormsPlanoPaciente
        pacienteId={pacienteId}
        onClose={fecharFormulario}
        onCreated={aoSalvar}
      />
    );
  }

  if (editando) {
    return (
      <FormsPlanoPaciente
        pacienteId={pacienteId}
        data={editando}
        onClose={fecharFormulario}
        onCreated={aoSalvar}
      />
    );
  }

  if (aplicando) {
    return (
      <AplicarModeloPanel
        pacienteId={pacienteId}
        onCancel={() => setAplicando(false)}
        onApplied={(planoId) => {
          setAplicando(false);
          void carregar().then((atualizados) => {
            const aplicado = atualizados.find((item) => item.id === planoId);
            if (aplicado) setSelecionado(aplicado);
          });
        }}
      />
    );
  }

  if (selecionado) {
    return (
      <PlanoPacienteDetail
        plano={selecionado}
        onVoltar={() => setSelecionado(null)}
        onEditar={() => setEditando(selecionado)}
        onDuplicar={() => void duplicar(selecionado)}
        onExcluir={() => void excluir(selecionado)}
        excluirArmado={excluirArmado === selecionado.id}
      />
    );
  }

  return (
    <div className="space-y-5">
      <section className="panel p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Utensils size={17} className="text-[var(--green-text)]" />
              <h2 className="text-[15px] font-bold">Planos alimentares</h2>
            </div>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Planos deste paciente, privados para você. Crie um plano do zero
              ou aplique um modelo da biblioteca — a cópia é independente do
              modelo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setAplicando(true)}>
              <Copy size={14} />
              Usar modelo
            </button>
            <button className="btn-primary" onClick={() => setCriando(true)}>
              <Plus size={14} />
              Novo plano
            </button>
          </div>
        </div>
      </section>

      {loading && <p className="text-[12px] text-[var(--muted)]">Carregando planos…</p>}

      {!loading && planos.length === 0 && (
        <section className="panel p-4">
          <p className="text-[12px] text-[var(--ink-soft)]">
            Nenhum plano alimentar ainda. Crie um plano ou aplique um modelo
            da biblioteca para começar.
          </p>
        </section>
      )}

      <div className="space-y-3">
        {planos.map((plano) => (
          <article key={plano.id} className="panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <button
                  onClick={() => setSelecionado(plano)}
                  className="text-left text-[13px] font-bold text-[var(--ink)] hover:underline"
                >
                  {plano.nome}
                </button>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {plano.refeicoes.length}{" "}
                  {plano.refeicoes.length === 1 ? "refeição" : "refeições"} ·{" "}
                  {fmt(plano.totais.energiaKcal)} kcal/dia
                  {plano.metaKcal ? ` · meta ${fmt(plano.metaKcal)} kcal` : ""}
                  {plano.versaoDe ? " · aplicado de modelo" : ""}
                  {` · criado em ${formatarData(plano.criadoEm)}`}
                </p>
                {plano.descricao && (
                  <p className="mt-1 text-[11px] text-[var(--ink-soft)]">{plano.descricao}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  aria-label={`Ver detalhes de ${plano.nome}`}
                  onClick={() => setSelecionado(plano)}
                  className="btn-secondary"
                >
                  Detalhes
                </button>
                <button
                  aria-label={`Editar ${plano.nome}`}
                  onClick={() => setEditando(plano)}
                  className="rounded-lg p-2 text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                >
                  <Pencil size={14} />
                </button>
                <button
                  aria-label={`Duplicar ${plano.nome}`}
                  onClick={() => void duplicar(plano)}
                  className="rounded-lg p-2 text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                >
                  <Copy size={14} />
                </button>
                <button
                  aria-label={`Excluir ${plano.nome}`}
                  onClick={() => void excluir(plano)}
                  className={`rounded-lg p-2 hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] ${
                    excluirArmado === plano.id
                      ? "bg-[var(--red-soft)] font-semibold text-[var(--red-text)]"
                      : "text-[var(--ink-soft)]"
                  }`}
                >
                  {excluirArmado === plano.id ? (
                    <span className="text-[11px]">Confirmar exclusão</span>
                  ) : (
                    <Trash2 size={14} />
                  )}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function AplicarModeloPanel({
  pacienteId,
  onCancel,
  onApplied,
}: {
  pacienteId: string;
  onCancel: () => void;
  onApplied: (planoId: string) => void;
}) {
  const [modelos, setModelos] = useState<PlanoModeloPage["items"]>([]);
  const [loading, setLoading] = useState(false);
  const [aplicandoId, setAplicandoId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ modelos: PlanoModeloPage }>(
      "/plan-templates?publicado=true&pageSize=50"
    )
      .then((response) => setModelos(response.modelos.items))
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Erro ao buscar modelos.")
      )
      .finally(() => setLoading(false));
  }, []);

  async function aplicar(modeloId: string, nome: string) {
    setAplicandoId(modeloId);
    try {
      const response = await apiRequest<{ plano: { planoId: string; nome: string } }>(
        `/plan-templates/${modeloId}/aplicar`,
        { method: "POST", data: { pacienteId } }
      );
      toast.success(`Modelo "${nome}" aplicado ao paciente.`);
      onApplied(response.plano.planoId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao aplicar modelo.");
    } finally {
      setAplicandoId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">Usar modelo</h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Escolha um modelo publicado da biblioteca. O plano do paciente é
              criado como cópia — mudar o modelo depois não altera este plano.
            </p>
          </div>
          <button className="btn-secondary" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </section>

      {loading && <p className="text-[12px] text-[var(--muted)]">Carregando modelos…</p>}

      {!loading && modelos.length === 0 && (
        <section className="panel p-4">
          <p className="text-[12px] text-[var(--ink-soft)]">
            Nenhum modelo publicado na biblioteca.
          </p>
        </section>
      )}

      <div className="space-y-3">
        {modelos.map((modelo) => (
          <article key={modelo.id} className="panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[13px] font-bold text-[var(--ink)]">
                  {modelo.nome}
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {modelo.refeicoes.length}{" "}
                  {modelo.refeicoes.length === 1 ? "refeição" : "refeições"} ·{" "}
                  {fmt(modelo.totais.energiaKcal)} kcal/dia
                  {modelo.metaKcal ? ` · meta ${fmt(modelo.metaKcal)} kcal` : ""}
                </p>
                {modelo.descricao && (
                  <p className="mt-1 text-[11px] text-[var(--ink-soft)]">{modelo.descricao}</p>
                )}
              </div>
              <button
                className="btn-primary"
                disabled={aplicandoId === modelo.id}
                onClick={() => void aplicar(modelo.id, modelo.nome)}
              >
                <Copy size={14} />
                Aplicar ao paciente
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function PlanoPacienteDetail({
  plano,
  onVoltar,
  onEditar,
  onDuplicar,
  onExcluir,
  excluirArmado,
}: {
  plano: PlanoPacienteRecord;
  onVoltar: () => void;
  onEditar: () => void;
  onDuplicar: () => void;
  onExcluir: () => void;
  excluirArmado: boolean;
}) {
  const [resumo, setResumo] = useState<PlanoPacienteResumo | null>(null);

  useEffect(() => {
    apiRequest<{ resumo: PlanoPacienteResumo }>(`/plans/${plano.id}/summary`)
      .then((response) => setResumo(response.resumo))
      .catch(() => setResumo(null));
  }, [plano.id]);

  return (
    <div className="space-y-5">
      <section className="panel p-4">
        <button className="btn-secondary mb-3" onClick={onVoltar}>
          <ArrowLeft size={14} />
          Voltar aos planos
        </button>
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Utensils size={17} className="text-[var(--green-text)]" />
              <h2 className="text-[15px] font-bold">{plano.nome}</h2>
              {plano.versaoDe && (
                <span className="pill pill-success">Aplicado de modelo</span>
              )}
            </div>
            {plano.descricao && (
              <p className="mt-1 text-[11px] text-[var(--muted)]">{plano.descricao}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button className="btn-secondary" onClick={() => window.print()}>
              <Printer size={14} />
              Imprimir / PDF
            </button>
            <button className="btn-secondary" onClick={onDuplicar}>
              <Copy size={14} />
              Duplicar
            </button>
            <button className="btn-secondary" onClick={onEditar}>
              <Pencil size={14} />
              Editar
            </button>
            <button
              className={`btn-secondary ${excluirArmado ? "bg-[var(--red-soft)] font-semibold text-[var(--red-text)]" : ""}`}
              onClick={onExcluir}
            >
              <Trash2 size={14} />
              {excluirArmado ? "Confirmar exclusão" : "Excluir"}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">Energia do plano</div>
            <div className="mt-1 text-[18px] font-bold">
              {fmt(plano.totais.energiaKcal)}{" "}
              <span className="text-[10px] font-medium">kcal</span>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">Meta energética</div>
            <div className="mt-1 text-[18px] font-bold">
              {plano.metaKcal ? (
                <>
                  {fmt(plano.metaKcal)}{" "}
                  <span className="text-[10px] font-medium">kcal</span>
                </>
              ) : (
                "—"
              )}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">Refeições</div>
            <div className="mt-1 text-[18px] font-bold">{plano.refeicoes.length}</div>
          </div>
          <div className="rounded-xl bg-[var(--amber-soft)] p-3">
            <div className="text-[10px] text-[var(--amber-text)]">Diferença para o alvo</div>
            <div className="mt-1 text-[18px] font-bold">
              {resumo && resumo.diferencaKcal !== null ? (
                <>
                  {resumo.diferencaKcal > 0 ? "+" : ""}
                  {fmt(resumo.diferencaKcal)}{" "}
                  <span className="text-[10px] font-medium">kcal</span>
                </>
              ) : (
                "—"
              )}
            </div>
          </div>
        </div>

        {resumo && (
          <p className="mt-3 text-[11px] leading-5 text-[var(--ink-soft)]">
            {resumo.alvoKcal !== null ? (
              <>
                Alvo energético: {fmt(resumo.alvoKcal)} kcal/dia (
                {resumo.metaKcal !== null
                  ? "meta do plano"
                  : `GET da última medição${resumo.ultimaMedicaoEm ? `, ${formatarData(resumo.ultimaMedicaoEm)}` : ""}`}
                ; TMB {resumo.tmbKcal !== null ? `${fmt(resumo.tmbKcal)} kcal` : "—"}).
              </>
            ) : (
              "Sem alvo energético: defina a meta do plano ou registre uma medição para usar o GET como referência."
            )}
          </p>
        )}

        {resumo && resumo.dadosAusentes.length > 0 && (
          <p className="mt-2 rounded-lg bg-[var(--amber-soft)] p-3 text-[11px] leading-5 text-[var(--amber-text)]">
            Dados nutricionais ausentes (não somados como zero):{" "}
            {resumo.dadosAusentes
              .map((item) => `${item.alimento} — ${item.nutriente}`)
              .join("; ")}
            .
          </p>
        )}
      </section>

      <div className="space-y-4">
        {plano.refeicoes.map((refeicao) => (
          <section key={refeicao.id} className="panel overflow-hidden p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                  <Utensils size={16} />
                </div>
                <div>
                  <div className="text-[12px] font-bold">{refeicao.nome}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--muted)]">
                    <Clock3 size={11} />
                    {refeicao.horario ?? "sem horário"} · {refeicao.itens.length}{" "}
                    {refeicao.itens.length === 1 ? "item" : "itens"}
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[13px] font-bold">
                  {refeicao.energiaKcal === null
                    ? "—"
                    : `${fmt(refeicao.energiaKcal)} kcal`}
                </div>
                <div className="text-[10px] text-[var(--muted)]">
                  P {refeicao.proteinaG === null ? "—" : fmt(refeicao.proteinaG, 1)}g · C{" "}
                  {refeicao.carboidratoG === null ? "—" : fmt(refeicao.carboidratoG, 1)}g
                  · L {refeicao.lipidiosG === null ? "—" : fmt(refeicao.lipidiosG, 1)}g
                </div>
              </div>
            </div>
            <ul className="space-y-2 p-4">
              {refeicao.itens.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] p-3 text-[11px]"
                >
                  <span className="font-semibold text-[var(--ink)]">
                    {item.alimentoNome}
                    <span className="ml-2 font-normal text-[var(--muted)]">
                      {fmt(item.gramas)} g
                    </span>
                  </span>
                  <span className="text-[var(--ink-soft)]">
                    {item.energiaKcal === null
                      ? "—"
                      : `${fmt(item.energiaKcal)} kcal`}
                    {" · "}P{" "}
                    {item.proteinaG === null ? "—" : fmt(item.proteinaG, 1)}g · C{" "}
                    {item.carboidratoG === null ? "—" : fmt(item.carboidratoG, 1)}g · L{" "}
                    {item.lipidiosG === null ? "—" : fmt(item.lipidiosG, 1)}g
                  </span>
                </li>
              ))}
              {refeicao.itens.length === 0 && (
                <li className="text-[11px] text-[var(--muted)]">
                  Refeição sem itens registrados.
                </li>
              )}
            </ul>
          </section>
        ))}
      </div>

      <section className="panel p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-[12px] font-bold">Total diário do plano</div>
          <div className="text-[17px] font-bold text-[var(--green-text)]">
            {fmt(plano.totais.energiaKcal)} kcal
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-[var(--panel-soft)] p-2 text-center text-[11px]">
            Proteínas
            <div className="font-bold">{fmt(plano.totais.proteinaG, 1)} g</div>
          </div>
          <div className="rounded-lg bg-[var(--panel-soft)] p-2 text-center text-[11px]">
            Carboidratos
            <div className="font-bold">{fmt(plano.totais.carboidratoG, 1)} g</div>
          </div>
          <div className="rounded-lg bg-[var(--panel-soft)] p-2 text-center text-[11px]">
            Lipídios
            <div className="font-bold">{fmt(plano.totais.lipidiosG, 1)} g</div>
          </div>
        </div>
        {resumo && resumo.ultimaMedicaoEm && (
          <p className="mt-3 text-[10px] leading-5 text-[var(--muted)]">
            GET e TMB da última medição (
            {formatarData(resumo.ultimaMedicaoEm)}). O construtor detalhado do
            plano, com ajuste fino por refeição, chega no próximo passo do
            projeto.
          </p>
        )}
      </section>
    </div>
  );
}
