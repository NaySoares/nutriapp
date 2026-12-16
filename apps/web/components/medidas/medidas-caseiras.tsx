"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ajustarGramasParaMedida,
  converterMedidaParaGramas,
  decomporDescricaoMedida,
  montarDescricaoMedida,
  TAG_MEDIDA_PADRAO,
  TAG_MEDIDA_PESSOAL,
  TAG_MEDIDA_PESSOAL_ADMIN,
  UTENSILIOS_MEDIDA_CASEIRA,
  UTENSILIO_OUTRA,
  type MedidaCaseiraRecord,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { useAuthStore } from "../../stores/auth-store";
import { usePersonaStore } from "../../stores/persona-store";

/**
 * Medidas caseiras na tela (decisão do usuário, 2026-12-15): pessoal de
 * cada nutricionista (tag "Criada por você", só ela vê) e padrão do
 * sistema (tag "Padrão do sistema", visível para todas) lado a lado.
 * Cadastro estruturado — utensílio da lista fixa + qualificador curto
 * opcional + gramas; "outra" é texto livre e nasce só pessoal. O admin
 * cura em `CuradoriaMedidasAdmin`: "Tornar padrão" copia (com
 * renomeação opcional) e a original continua pessoal.
 *
 * Padrão visual do site (globals.css): `.panel`, `.section-title`
 * (15px), `.section-subtitle` (11px), escala de texto 11/12/13px e
 * `mb-5` entre blocos. Hierarquia: a ação principal de cada bloco é o
 * botão primário; tags e gramas são leitura rápida ao lado do nome.
 */

const inputClass =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]";
const labelClass =
  "mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]";

const fmtGramas = (gramas: number) =>
  `${gramas.toLocaleString("pt-BR", {
    maximumFractionDigits: Number.isInteger(gramas) ? 0 : 2,
  })} g`;

/**
 * Tag da medida. Na listagem do admin (`admin`), a pessoal é "Criada por
 * nutricionista" — "Criada por você" só faz sentido na tela da própria
 * nutricionista, que é quem criou.
 */
export function TagMedida({
  padrao,
  admin = false,
}: {
  padrao: boolean;
  admin?: boolean;
}) {
  return (
    <span
      className={`pill ${
        padrao
          ? "bg-[var(--blue-soft)] text-[var(--blue-text)]"
          : "bg-[var(--green-soft)] text-[var(--green-text)]"
      }`}
    >
      {padrao
        ? TAG_MEDIDA_PADRAO
        : admin
          ? TAG_MEDIDA_PESSOAL_ADMIN
          : TAG_MEDIDA_PESSOAL}
    </span>
  );
}

/** Quem pode editar/arquivar na tela: a dona ou o admin (padrão, só admin). */
function usePodeGerenciarMedida() {
  const user = useAuthStore((state) => state.user);
  const persona = usePersonaStore((state) => state.persona);
  const donoEfetivoId = persona?.nutricionistaId ?? user?.id;
  const isAdmin = !persona && user?.role === "ADMINISTRADOR";
  return useCallback(
    (medida: MedidaCaseiraRecord) =>
      isAdmin ||
      (medida.criadoPor !== null && medida.criadoPor === donoEfetivoId),
    [isAdmin, donoEfetivoId],
  );
}

type FormMedidaState = {
  utensilio: string;
  qualificador: string;
  descricaoLivre: string;
  gramas: string;
};

function estadoInicial(medida?: MedidaCaseiraRecord): FormMedidaState {
  if (!medida) {
    return {
      utensilio: "colher de sopa",
      qualificador: "",
      descricaoLivre: "",
      gramas: "",
    };
  }
  const decomposta = decomporDescricaoMedida(medida.descricao);
  return {
    utensilio: decomposta.utensilio,
    qualificador: decomposta.qualificador,
    descricaoLivre: decomposta.descricaoLivre,
    gramas: String(medida.gramas),
  };
}

/** Dados do cadastro estruturado de uma medida (criar ou editar). */
export type DadosMedidaCaseira = {
  utensilio: string;
  qualificador: string | null;
  descricaoLivre: string | null;
  gramas: number;
};

/**
 * Formulário do cadastro estruturado (criar ou editar). A descrição
 * montada aparece como prévia antes de salvar — é o texto que vai para
 * o plano e para os PDFs.
 */
export function FormMedidaCaseira({
  inicial,
  rotuloSalvar,
  onSalvar,
  onCancelar,
}: {
  inicial?: MedidaCaseiraRecord;
  rotuloSalvar: string;
  onSalvar: (dados: DadosMedidaCaseira) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [form, setForm] = useState<FormMedidaState>(() =>
    estadoInicial(inicial),
  );
  const [salvando, setSalvando] = useState(false);
  const outra = form.utensilio === UTENSILIO_OUTRA;
  const descricao = montarDescricaoMedida(form);
  const gramas = Number(form.gramas.replace(",", "."));
  const valido =
    descricao !== null && Number.isFinite(gramas) && gramas > 0;

  async function salvar() {
    if (!valido || salvando) return;
    setSalvando(true);
    try {
      await onSalvar({
        utensilio: form.utensilio,
        qualificador: outra ? null : form.qualificador.trim() || null,
        descricaoLivre: outra ? form.descricaoLivre.trim() : null,
        gramas,
      });
    } finally {
      setSalvando(false);
    }
  }

  return (
    // Enter aqui não pode submeter o formulário de alimento quando a
    // seção de medidas está embutida nele (criar/editar alimento).
    <div
      className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3"
      onKeyDown={(e) => {
        if (e.key === "Enter") e.preventDefault();
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_110px]">
        <label className="block">
          <span className={labelClass}>Utensílio</span>
          <select
            aria-label="Utensílio da medida"
            value={form.utensilio}
            onChange={(e) => setForm({ ...form, utensilio: e.target.value })}
            className={inputClass}
          >
            {UTENSILIOS_MEDIDA_CASEIRA.map((utensilio) => (
              <option key={utensilio} value={utensilio}>
                {utensilio}
              </option>
            ))}
            <option value={UTENSILIO_OUTRA}>outra (texto livre)</option>
          </select>
        </label>
        {outra ? (
          <label className="block">
            <span className={labelClass}>Descrição da medida</span>
            <input
              aria-label="Descrição livre da medida"
              value={form.descricaoLivre}
              onChange={(e) =>
                setForm({ ...form, descricaoLivre: e.target.value })
              }
              placeholder="Ex.: pegador de macarrão"
              className={inputClass}
            />
          </label>
        ) : (
          <label className="block">
            <span className={labelClass}>Qualificador (opcional)</span>
            <input
              aria-label="Qualificador da medida"
              value={form.qualificador}
              onChange={(e) =>
                setForm({ ...form, qualificador: e.target.value })
              }
              placeholder="cheia, rasa, média…"
              className={inputClass}
            />
          </label>
        )}
        <label className="block">
          <span className={labelClass}>Gramas</span>
          <input
            aria-label="Gramas da medida"
            type="number"
            min="0"
            step="any"
            value={form.gramas}
            onChange={(e) => setForm({ ...form, gramas: e.target.value })}
            placeholder="15"
            className={inputClass}
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[var(--muted)]">
          {descricao && Number.isFinite(gramas) && gramas > 0 ? (
            <>
              Fica:{" "}
              <strong className="text-[var(--ink)]">{descricao}</strong> ={" "}
              {fmtGramas(gramas)}
            </>
          ) : (
            "Escolha o utensílio e informe os gramas."
          )}
          {outra && " Medida de texto livre nasce só sua."}
        </p>
        <div className="flex gap-2">
          {onCancelar && (
            <button type="button" className="btn-secondary" onClick={onCancelar}>
              Cancelar
            </button>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={!valido || salvando}
            onClick={() => void salvar()}
          >
            <Check size={14} />
            {salvando ? "Salvando…" : rotuloSalvar}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Lista + cadastro das medidas de um alimento já existente. Serve
 * para qualquer alimento, inclusive TACO — cadastrar medida pessoal
 * não edita o alimento (a nutricionista não edita alimento TACO, mas
 * pode ter as medidas dela nele). Criar/editar/arquivar salva na
 * hora, independente de qualquer formulário ao redor.
 */
function ListaMedidasDoAlimento({
  alimentoId,
  botaoNovaSecundario = false,
}: {
  alimentoId: string;
  /** Embutida no formulário do alimento, a ação principal é salvar o alimento. */
  botaoNovaSecundario?: boolean;
}) {
  const [medidas, setMedidas] = useState<MedidaCaseiraRecord[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [criando, setCriando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const podeGerenciar = usePodeGerenciarMedida();

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const response = await apiRequest<{ medidas: MedidaCaseiraRecord[] }>(
        `/foods/${alimentoId}/medidas`,
      );
      setMedidas(response.medidas);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao buscar medidas.",
      );
    } finally {
      setCarregando(false);
    }
  }, [alimentoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar(dados: {
    utensilio: string;
    qualificador: string | null;
    descricaoLivre: string | null;
    gramas: number;
  }) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta medida altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/foods/${alimentoId}/medidas`,
        { method: "POST", data: dados },
      );
      setMedidas((atuais) => [...atuais, response.medida]);
      setCriando(false);
      toast.success(
        `Medida “${response.medida.descricao}” criada. Ela é só sua.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao criar a medida.",
      );
    }
  }

  async function editar(
    medida: MedidaCaseiraRecord,
    dados: {
      utensilio: string;
      qualificador: string | null;
      descricaoLivre: string | null;
      gramas: number;
    },
  ) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta alteração muda os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/medidas/${medida.id}`,
        { method: "PATCH", data: dados },
      );
      setMedidas((atuais) =>
        atuais.map((item) =>
          item.id === medida.id ? response.medida : item,
        ),
      );
      setEditandoId(null);
      toast.success("Medida atualizada. Planos já feitos não mudam.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao editar a medida.",
      );
    }
  }

  async function arquivar(medida: MedidaCaseiraRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Este arquivamento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/medidas/${medida.id}/archive`, { method: "POST" });
      setMedidas((atuais) => atuais.filter((item) => item.id !== medida.id));
      toast.success(
        `Medida “${medida.descricao}” arquivada. Planos já feitos não mudam.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao arquivar a medida.",
      );
    }
  }

  return (
    <div className="flex w-full min-w-0 flex-col">
      <div className="mb-5 space-y-2">
        {carregando && (
          <p className="text-[12px] text-[var(--muted)]">Carregando medidas…</p>
        )}
        {!carregando && medidas.length === 0 && (
          <p className="text-[12px] text-[var(--ink-soft)]">
            Nenhuma medida caseira para este alimento ainda. Crie a primeira
            — ela fica só sua e já pode ser usada no plano e nas receitas.
          </p>
        )}
        {medidas.map((medida) =>
          editandoId === medida.id ? (
            <FormMedidaCaseira
              key={medida.id}
              inicial={medida}
              rotuloSalvar="Salvar medida"
              onSalvar={(dados) => editar(medida, dados)}
              onCancelar={() => setEditandoId(null)}
            />
          ) : (
            <div
              key={medida.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <span className="text-[12px] font-semibold text-[var(--ink)]">
                  {medida.descricao}
                </span>
                <span className="ml-2 text-[11px] text-[var(--muted)]">
                  = {fmtGramas(medida.gramas)}
                </span>
              </div>
              <TagMedida padrao={medida.padrao} />
              {podeGerenciar(medida) && (
                <>
                  <button
                    type="button"
                    aria-label={`Editar medida ${medida.descricao}`}
                    title="Editar"
                    onClick={() => setEditandoId(medida.id)}
                    className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Arquivar medida ${medida.descricao}`}
                    title="Arquivar"
                    onClick={() => void arquivar(medida)}
                    className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                  >
                    <Archive size={13} />
                  </button>
                </>
              )}
            </div>
          ),
        )}
      </div>

      {criando ? (
        <FormMedidaCaseira
          rotuloSalvar="Criar medida"
          onSalvar={criar}
          onCancelar={() => setCriando(false)}
        />
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            className={botaoNovaSecundario ? "btn-secondary" : "btn-primary"}
            onClick={() => setCriando(true)}
          >
            <Plus size={14} />
            Nova medida
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Conteúdo do modal de medidas da listagem de Alimentos. Quem fecha
 * é o ModalHost — o "X" dele (canto superior direito) e a tecla ESC;
 * este conteúdo não desenha um segundo "X" (antes os dois ficavam
 * sobrepostos no mesmo canto). O `pr-10` reserva o espaço desse "X"
 * para o subtítulo não passar por baixo dele.
 */
export function MedidasDoAlimento({
  alimentoId,
  alimentoNome,
}: {
  alimentoId: string;
  alimentoNome: string;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col">
      <div className="mb-5 pr-10">
        <h2 className="section-title">Medidas caseiras</h2>
        <p className="section-subtitle">
          {alimentoNome} · as padrão do sistema valem para todas; as suas
          só você vê e usa nos planos e receitas.
        </p>
      </div>
      <ListaMedidasDoAlimento alimentoId={alimentoId} />
    </div>
  );
}

/**
 * Campo de medidas caseiras dentro do formulário de alimento
 * (criar e editar), sem tirar o modal da listagem:
 * - editando (alimento com id): a mesma lista do modal, salvando na
 *   hora a cada criar/editar/arquivar;
 * - criando (ainda sem id): as medidas ficam pendentes na tela e o
 *   formulário as salva logo depois de criar o alimento, já com o
 *   id novo. Nascem pessoais ("Criada por você"), como no modal.
 * Alimento TACO: a nutricionista não abre a edição dele (só o admin
 * gerencia), então para ela as medidas pessoais continuam pelo modal
 * da listagem; o admin editando um TACO vê esta seção normalmente.
 */
export function CampoMedidasCaseiras({
  alimentoId,
  pendentes,
  onPendentesChange,
}: {
  alimentoId: string | null;
  pendentes: DadosMedidaCaseira[];
  onPendentesChange: (pendentes: DadosMedidaCaseira[]) => void;
}) {
  const [adicionando, setAdicionando] = useState(false);

  async function adicionarPendente(dados: DadosMedidaCaseira) {
    const descricao = montarDescricaoMedida(dados);
    const duplicada = pendentes.some(
      (pendente) =>
        montarDescricaoMedida(pendente) === descricao &&
        pendente.gramas === dados.gramas,
    );
    if (duplicada) {
      toast.error(
        `Essa medida já está na lista: “${descricao}” de ${fmtGramas(dados.gramas)}.`,
      );
      return;
    }
    onPendentesChange([...pendentes, dados]);
    setAdicionando(false);
  }

  return (
    <div className="border-t border-[var(--line)] pt-4">
      <div className="mb-5">
        <h3 className="section-title">Medidas caseiras</h3>
        <p className="section-subtitle">
          {alimentoId
            ? "As padrão do sistema valem para todas; as suas só você vê. Criar, editar ou arquivar uma medida salva na hora, mesmo sem salvar o alimento."
            : "Adicione agora e elas são salvas junto, logo depois de criar o alimento. Nascem só suas e já podem ser usadas nos planos e receitas."}
        </p>
      </div>

      {alimentoId ? (
        <ListaMedidasDoAlimento alimentoId={alimentoId} botaoNovaSecundario />
      ) : (
        <div className="flex w-full min-w-0 flex-col">
          <div className="mb-5 space-y-2">
            {pendentes.length === 0 && !adicionando && (
              <p className="text-[12px] text-[var(--ink-soft)]">
                Nenhuma medida caseira ainda. Você pode adicionar agora ou
                depois, pelo botão de medidas na listagem de alimentos.
              </p>
            )}
            {pendentes.map((pendente, indice) => {
              const descricao = montarDescricaoMedida(pendente) ?? "Medida";
              return (
                <div
                  key={`${descricao}-${pendente.gramas}-${indice}`}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-[12px] font-semibold text-[var(--ink)]">
                      {descricao}
                    </span>
                    <span className="ml-2 text-[11px] text-[var(--muted)]">
                      = {fmtGramas(pendente.gramas)}
                    </span>
                  </div>
                  <TagMedida padrao={false} />
                  <button
                    type="button"
                    aria-label={`Remover medida ${descricao} da lista`}
                    title="Remover da lista"
                    onClick={() =>
                      onPendentesChange(
                        pendentes.filter((_, i) => i !== indice),
                      )
                    }
                    className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--red-text)]"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          {adicionando ? (
            <FormMedidaCaseira
              rotuloSalvar="Adicionar medida"
              onSalvar={adicionarPendente}
              onCancelar={() => setAdicionando(false)}
            />
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAdicionando(true)}
              >
                <Plus size={14} />
                Nova medida
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export type SelecaoMedida = {
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  /** Gramas convertidos; null = manter as gramas atuais (uso direto). */
  gramas: number | null;
};

/**
 * Seletor de medida de um item (plano do paciente, modelo e receita):
 * escolher a medida (com a tag) + a quantidade converte para gramas;
 * "Sem medida" volta ao uso direto em gramas, sem apagar o valor.
 * Medida já prescrita mas arquivada/indisponível continua aparecendo
 * pelo snapshot, sem conversão nova.
 *
 * Item que já tem gramas na tela (`gramasAtuais` > 0, decisão do
 * usuário 2026-12-15): selecionar a medida preenche o multiplicador
 * arredondando para CIMA (80 g com medida de 40 g → 2 × = 80 g;
 * 70 g → 2 × = 80 g), sempre corrigindo para cima; se o resultado
 * passar da quantidade original em mais de 20%, um toast avisa.
 */
export function SeletorMedidaCaseira({
  alimentoId,
  alimentoNome,
  medidaId,
  medidaDescricao,
  quantidadeMedida,
  gramasAtuais,
  onChange,
}: {
  alimentoId: string | null;
  alimentoNome: string;
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  /** Gramas já na tela do item; com valor > 0, selecionar ajusta para cima. */
  gramasAtuais?: number | null;
  onChange: (selecao: SelecaoMedida) => void;
}) {
  const [medidas, setMedidas] = useState<MedidaCaseiraRecord[]>([]);
  const [criando, setCriando] = useState(false);

  const carregar = useCallback(async () => {
    if (!alimentoId) {
      setMedidas([]);
      return;
    }
    try {
      const response = await apiRequest<{ medidas: MedidaCaseiraRecord[] }>(
        `/foods/${alimentoId}/medidas`,
      );
      setMedidas(response.medidas);
      return response.medidas;
    } catch {
      setMedidas([]);
      return [];
    }
  }, [alimentoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const selecionada = medidas.find((medida) => medida.id === medidaId);
  const indisponivel = Boolean(medidaId && !selecionada);

  /**
   * Seleção a partir dos gramas na tela: multiplicador para cima e
   * toast quando o ajuste passa de +20% sobre a quantidade original.
   * Sem gramas na tela, mantém a quantidade atual (ou 1).
   */
  function selecaoAjustada(medida: MedidaCaseiraRecord): SelecaoMedida {
    if (gramasAtuais && gramasAtuais > 0) {
      const ajuste = ajustarGramasParaMedida(gramasAtuais, medida.gramas);
      if (ajuste.excessoPct > 20) {
        toast.warning(
          `A medida “${medida.descricao}” ajustou ${alimentoNome} de ` +
            `${fmtGramas(gramasAtuais)} para ${fmtGramas(ajuste.gramas)} ` +
            `(${ajuste.quantidadeMedida} × ${medida.descricao}), ` +
            `${ajuste.excessoPct.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% ` +
            `a mais que a quantidade original. Confira a porção.`,
        );
      }
      return {
        medidaId: medida.id,
        medidaDescricao: medida.descricao,
        quantidadeMedida: ajuste.quantidadeMedida,
        gramas: ajuste.gramas,
      };
    }
    const quantidade = quantidadeMedida ?? 1;
    return {
      medidaId: medida.id,
      medidaDescricao: medida.descricao,
      quantidadeMedida: quantidade,
      gramas: converterMedidaParaGramas(quantidade, medida.gramas),
    };
  }

  function escolher(id: string) {
    if (!id) {
      onChange({
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        gramas: null,
      });
      return;
    }
    const medida = medidas.find((item) => item.id === id);
    if (!medida) return;
    onChange(selecaoAjustada(medida));
  }

  function mudarQuantidade(valor: string) {
    if (!selecionada) return;
    const quantidade = Number(valor.replace(",", "."));
    if (!Number.isFinite(quantidade) || quantidade < 0) return;
    onChange({
      medidaId: selecionada.id,
      medidaDescricao: selecionada.descricao,
      quantidadeMedida: quantidade,
      gramas: converterMedidaParaGramas(quantidade, selecionada.gramas),
    });
  }

  async function criar(dados: {
    utensilio: string;
    qualificador: string | null;
    descricaoLivre: string | null;
    gramas: number;
  }) {
    if (!alimentoId) return;
    if (
      !(await confirmarAcaoEmPersona(
        "Esta medida altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/foods/${alimentoId}/medidas`,
        { method: "POST", data: dados },
      );
      setMedidas((atuais) => [...atuais, response.medida]);
      setCriando(false);
      // Criar e usar segue a mesma regra de selecionar: com gramas na
      // tela, o multiplicador acompanha a quantidade, para cima.
      onChange(selecaoAjustada(response.medida));
      toast.success(
        `Medida “${response.medida.descricao}” criada. Ela é só sua.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao criar a medida.",
      );
    }
  }

  if (!alimentoId) return null;

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-[var(--muted)]">
          <span className="shrink-0 font-semibold">Medida caseira</span>
          <select
            aria-label={`Medida caseira de ${alimentoNome}`}
            value={medidaId ?? ""}
            onChange={(e) => escolher(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-[11px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
          >
            <option value="">Sem medida (só gramas)</option>
            {indisponivel && (
              <option value={medidaId ?? ""}>
                {medidaDescricao ?? "Medida"} (arquivada)
              </option>
            )}
            {medidas.map((medida) => (
              <option key={medida.id} value={medida.id}>
                {medida.descricao} = {fmtGramas(medida.gramas)} ·{" "}
                {medida.padrao ? TAG_MEDIDA_PADRAO : TAG_MEDIDA_PESSOAL}
              </option>
            ))}
          </select>
        </label>
        {selecionada && (
          <>
            <label className="flex items-center gap-1 text-[11px] text-[var(--muted)]">
              <input
                aria-label={`Quantidade de ${selecionada.descricao} de ${alimentoNome}`}
                type="number"
                min="0"
                step="any"
                value={quantidadeMedida ?? 1}
                onChange={(e) => mudarQuantidade(e.target.value)}
                className="w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-[11px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
              />
              <span>
                × {selecionada.descricao} ={" "}
                {fmtGramas(
                  converterMedidaParaGramas(
                    quantidadeMedida ?? 1,
                    selecionada.gramas,
                  ),
                )}
              </span>
            </label>
            <TagMedida padrao={selecionada.padrao} />
          </>
        )}
        {indisponivel && medidaDescricao && (
          <span className="text-[11px] text-[var(--muted)]">
            {quantidadeMedida ?? ""} × {medidaDescricao} (arquivada — os
            gramas do item continuam valendo)
          </span>
        )}
        <button
          type="button"
          className="text-[11px] font-semibold text-[var(--green-text)]"
          onClick={() => setCriando((atual) => !atual)}
        >
          {criando ? "Fechar" : "+ Nova medida"}
        </button>
      </div>
      {criando && (
        <div className="mt-2">
          <FormMedidaCaseira
            rotuloSalvar="Criar e usar"
            onSalvar={criar}
            onCancelar={() => setCriando(false)}
          />
        </div>
      )}
    </div>
  );
}

/** Busca sem diferenciar maiúsculas nem acentos ("xicara" acha "xícara"). */
const normalizarBusca = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

type FiltroTipoMedida = "todas" | "padrao" | "pessoal";

function agruparPorAlimento(medidas: MedidaCaseiraRecord[]) {
  const porAlimento = new Map<string, MedidaCaseiraRecord[]>();
  for (const medida of medidas) {
    const nome = medida.alimentoNome ?? "Alimento";
    porAlimento.set(nome, [...(porAlimento.get(nome) ?? []), medida]);
  }
  return [...porAlimento.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], "pt-BR"),
  );
}

/** Tem medida ativa cadastrada, mas nenhuma padrão ativa (curadoria). */
function alimentoSemPadrao(itens: MedidaCaseiraRecord[]) {
  return (
    itens.some((item) => !item.arquivadoEm) &&
    !itens.some((item) => item.padrao && !item.arquivadoEm)
  );
}

/**
 * Curadoria do admin (seção da tela de administração): todos os
 * cadastros agrupados por alimento, com "Tornar padrão" por cópia —
 * a original continua pessoal; renomear na promoção é opcional (para
 * a medida "outra" de texto livre ganhar nome curado).
 *
 * Filtros (busca, tipo e "só alimentos sem medida padrão") são
 * client-side: `GET /admin/medidas` já devolve a lista completa, sem
 * paginação — só o "Mostrar arquivadas" busca de novo no servidor,
 * porque medida arquivada nem vem na resposta padrão. O filtro de
 * curadoria mostra os alimentos que têm medida cadastrada (ativa) mas
 * nenhuma padrão ativa: são os candidatos a "Tornar padrão". Medida
 * arquivada não conta dos dois lados — padrão arquivada não vale para
 * as nutricionistas e pessoal arquivada não pode ser promovida.
 */
export function CuradoriaMedidasAdmin() {
  const [medidas, setMedidas] = useState<MedidaCaseiraRecord[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [incluirArquivadas, setIncluirArquivadas] = useState(false);
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<FiltroTipoMedida>("todas");
  const [soSemPadrao, setSoSemPadrao] = useState(false);
  const [promovendoId, setPromovendoId] = useState<string | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const response = await apiRequest<{ medidas: MedidaCaseiraRecord[] }>(
        `/admin/medidas${incluirArquivadas ? "?incluirArquivadas=true" : ""}`,
      );
      setMedidas(response.medidas);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao buscar medidas.",
      );
    } finally {
      setCarregando(false);
    }
  }, [incluirArquivadas]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const grupos = useMemo(() => {
    const termo = normalizarBusca(busca);
    return agruparPorAlimento(medidas).flatMap(([alimentoNome, itens]) => {
      const semPadrao = alimentoSemPadrao(itens);
      if (soSemPadrao && !semPadrao) return [];
      // Busca que casa o alimento mostra o grupo inteiro; senão, só
      // as medidas cuja descrição ou criadora casa com o termo.
      const alimentoCasa =
        !termo || normalizarBusca(alimentoNome).includes(termo);
      const filtrados = itens.filter(
        (item) =>
          (tipo === "todas" || (tipo === "padrao") === item.padrao) &&
          (alimentoCasa ||
            normalizarBusca(item.descricao).includes(termo) ||
            normalizarBusca(item.criadoPorNome ?? "").includes(termo)),
      );
      return filtrados.length > 0
        ? [{ alimentoNome, itens: filtrados, semPadrao }]
        : [];
      });
  }, [medidas, busca, tipo, soSemPadrao]);

  const totalSemPadrao = useMemo(
    () =>
      agruparPorAlimento(medidas).filter(([, itens]) =>
        alimentoSemPadrao(itens),
      ).length,
    [medidas],
  );

  const totalFiltradas = grupos.reduce(
    (soma, grupo) => soma + grupo.itens.length,
    0,
  );
  const temFiltro =
    busca.trim() !== "" || tipo !== "todas" || soSemPadrao || incluirArquivadas;

  function limparFiltros() {
    setBusca("");
    setTipo("todas");
    setSoSemPadrao(false);
    setIncluirArquivadas(false);
  }

  async function promover(medida: MedidaCaseiraRecord) {
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/admin/medidas/${medida.id}/tornar-padrao`,
        {
          method: "POST",
          data: { descricao: novoNome.trim() || null },
        },
      );
      setMedidas((atuais) => [...atuais, response.medida]);
      setPromovendoId(null);
      setNovoNome("");
      toast.success(
        `“${response.medida.descricao}” virou padrão do sistema. A original continua pessoal de ${medida.criadoPorNome ?? "quem criou"}.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao tornar padrão.",
      );
    }
  }

  async function editar(
    medida: MedidaCaseiraRecord,
    dados: {
      utensilio: string;
      qualificador: string | null;
      descricaoLivre: string | null;
      gramas: number;
    },
  ) {
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/medidas/${medida.id}`,
        { method: "PATCH", data: dados },
      );
      setMedidas((atuais) =>
        atuais.map((item) =>
          item.id === medida.id ? response.medida : item,
        ),
      );
      setEditandoId(null);
      toast.success("Medida atualizada.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao editar a medida.",
      );
    }
  }

  async function arquivarOuRestaurar(medida: MedidaCaseiraRecord) {
    const acao = medida.arquivadoEm ? "restore" : "archive";
    try {
      const response = await apiRequest<{ medida: MedidaCaseiraRecord }>(
        `/medidas/${medida.id}/${acao}`,
        { method: "POST" },
      );
      setMedidas((atuais) =>
        incluirArquivadas
          ? atuais.map((item) =>
              item.id === medida.id ? response.medida : item,
            )
          : atuais.filter((item) => item.id !== medida.id),
      );
      toast.success(
        medida.arquivadoEm ? "Medida restaurada." : "Medida arquivada.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao atualizar a medida.",
      );
    }
  }

  return (
    <section className="panel mb-5 p-4 sm:p-5">
      <div className="mb-5">
        <h2 className="section-title">Medidas caseiras</h2>
        <p className="section-subtitle">
          Todos os cadastros, agrupados por alimento. “Tornar padrão”
          copia a medida pessoal — a original continua só de quem criou.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
          <SlidersHorizontal size={13} />
          Filtrar:
        </span>
        <label className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            type="search"
            aria-label="Buscar medida por alimento, descrição ou nutricionista"
            placeholder="Buscar alimento, medida ou nutricionista"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-64 max-w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] py-2 pl-8 pr-3 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
          />
        </label>
        <select
          aria-label="Filtrar por tipo de medida"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as FiltroTipoMedida)}
          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
        >
          <option value="todas">Todas as medidas</option>
          <option value="padrao">{TAG_MEDIDA_PADRAO}</option>
          <option value="pessoal">{TAG_MEDIDA_PESSOAL_ADMIN}</option>
        </select>
        <label className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
          <input
            type="checkbox"
            checked={soSemPadrao}
            onChange={(e) => setSoSemPadrao(e.target.checked)}
          />
          Só alimentos sem medida padrão
          {totalSemPadrao > 0 && (
            <span className="text-[var(--muted)]">({totalSemPadrao})</span>
          )}
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
          <input
            type="checkbox"
            checked={incluirArquivadas}
            onChange={(e) => setIncluirArquivadas(e.target.checked)}
          />
          Mostrar arquivadas
        </label>
        {temFiltro && (
          <button
            type="button"
            onClick={limparFiltros}
            className="flex items-center gap-1 px-2 py-2 text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-dark)]"
          >
            <RotateCcw size={12} />
            Limpar filtros
          </button>
        )}
        {!carregando && medidas.length > 0 && (
          <span className="ml-auto text-[11px] text-[var(--muted)]">
            {grupos.length}{" "}
            {grupos.length === 1 ? "alimento" : "alimentos"} ·{" "}
            {totalFiltradas}{" "}
            {totalFiltradas === 1 ? "medida" : "medidas"}
            {totalFiltradas !== medidas.length &&
              ` de ${medidas.length}`}
          </span>
        )}
      </div>

      {carregando && (
        <p className="text-[12px] text-[var(--muted)]">Carregando medidas…</p>
      )}
      {!carregando && medidas.length === 0 && (
        <p className="text-[12px] text-[var(--ink-soft)]">
          Nenhuma medida caseira cadastrada ainda.
        </p>
      )}
      {!carregando && medidas.length > 0 && grupos.length === 0 && (
        <p className="text-[12px] text-[var(--ink-soft)]">
          Nenhuma medida encontrada com esses filtros.{" "}
          <button
            type="button"
            onClick={limparFiltros}
            className="font-semibold text-[var(--green-text)]"
          >
            Limpar filtros
          </button>
        </p>
      )}

      <div className="space-y-5">
        {grupos.map(({ alimentoNome, itens, semPadrao }) => (
          <div key={alimentoNome}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h3 className="text-[13px] font-bold text-[var(--ink)]">
                {alimentoNome}
              </h3>
              {semPadrao && (
                <span className="pill bg-[var(--amber-soft)] text-[var(--amber-text)]">
                  Sem medida padrão
                </span>
              )}
            </div>
            <div className="space-y-2">
              {itens.map((medida) =>
                editandoId === medida.id ? (
                  <FormMedidaCaseira
                    key={medida.id}
                    inicial={medida}
                    rotuloSalvar="Salvar medida"
                    onSalvar={(dados) => editar(medida, dados)}
                    onCancelar={() => setEditandoId(null)}
                  />
                ) : (
                  <div
                    key={medida.id}
                    className="rounded-xl border border-[var(--line)] px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="text-[12px] font-semibold text-[var(--ink)]">
                          {medida.descricao}
                        </span>
                        <span className="ml-2 text-[11px] text-[var(--muted)]">
                          = {fmtGramas(medida.gramas)}
                          {!medida.padrao &&
                            ` · criada por ${medida.criadoPorNome ?? "nutricionista"}`}
                        </span>
                      </div>
                      <TagMedida padrao={medida.padrao} admin />
                      {medida.arquivadoEm && (
                        <span className="pill bg-[var(--panel-soft)] text-[var(--muted)]">
                          Arquivada
                        </span>
                      )}
                      {!medida.padrao && !medida.arquivadoEm && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => {
                            setPromovendoId(
                              promovendoId === medida.id ? null : medida.id,
                            );
                            setNovoNome(medida.descricao);
                          }}
                        >
                          Tornar padrão
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Editar medida ${medida.descricao}`}
                        title="Editar"
                        onClick={() => setEditandoId(medida.id)}
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`${medida.arquivadoEm ? "Restaurar" : "Arquivar"} medida ${medida.descricao}`}
                        title={medida.arquivadoEm ? "Restaurar" : "Arquivar"}
                        onClick={() => void arquivarOuRestaurar(medida)}
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                      >
                        {medida.arquivadoEm ? (
                          <ArchiveRestore size={13} />
                        ) : (
                          <Archive size={13} />
                        )}
                      </button>
                    </div>
                    {promovendoId === medida.id && (
                      <div className="mt-3 rounded-xl bg-[var(--panel-soft)] p-3">
                        <label className="block">
                          <span className={labelClass}>
                            Nome da medida padrão (pode renomear)
                          </span>
                          <input
                            aria-label="Nome da medida padrão"
                            value={novoNome}
                            onChange={(e) => setNovoNome(e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
                          A cópia padrão passa a valer para todas as
                          nutricionistas. A original continua pessoal de{" "}
                          {medida.criadoPorNome ?? "quem criou"} — editar ou
                          arquivar uma não altera a outra.
                        </p>
                        <div className="mt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setPromovendoId(null)}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => void promover(medida)}
                          >
                            <Check size={14} />
                            Tornar padrão
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
