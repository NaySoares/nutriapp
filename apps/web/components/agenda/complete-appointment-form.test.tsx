// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AppointmentRecord,
  ConclusaoFinanceira,
  Settings,
} from "@salgaapp/shared";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import { CompleteAppointmentForm } from "./complete-appointment-form";

function appointment(
  overrides: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  return {
    id: "appointment-id",
    nutricionistaId: "owner-id",
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    data: "2026-12-08",
    horario: "09:00",
    duracao: 45,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function settings(
  overrides: Partial<Settings> = {},
): Settings {
  return {
    ...DEFAULT_SETTINGS,
    valorConsultaBase: 220,
    valorRetornoBase: 150,
    ...overrides,
  };
}

function renderForm(props: {
  appointment?: AppointmentRecord;
  settings?: Settings | null;
  submitting?: boolean;
} = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <CompleteAppointmentForm
      appointment={props.appointment ?? appointment()}
      settings={props.settings === undefined ? settings() : props.settings}
      submitting={props.submitting ?? false}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
}

describe("CompleteAppointmentForm", () => {
  it("pré-preenche o valor base da consulta", () => {
    renderForm();

    const input = screen.getByLabelText(/Valor cobrado/) as HTMLInputElement;
    expect(input.value).toBe("220");
    expect(screen.getByText(/Valor base configurado: R\$ 220,00/)).toBeInTheDocument();
  });

  it("pré-preenche o valor do retorno para consulta de retorno", () => {
    renderForm({
      appointment: appointment({ tipoConsulta: "consulta_de_retorno" }),
    });

    const input = screen.getByLabelText(/Valor cobrado/) as HTMLInputElement;
    expect(input.value).toBe("150");
  });

  it("avisa quando o valor base não está configurado", () => {
    renderForm({
      settings: settings({ valorConsultaBase: null }),
    });

    const input = screen.getByLabelText(/Valor cobrado/) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(
      screen.getByText(/Valor base não configurado em Configurações/),
    ).toBeInTheDocument();
  });

  it("só oferece as formas de pagamento aceitas nas configurações", () => {
    renderForm({
      settings: settings({ formasPagamento: ["pix", "dinheiro"] }),
    });

    const select = screen.getByLabelText(
      /Forma de pagamento/,
    ) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "pix",
      "dinheiro",
    ]);
  });

  it("confirma com valor, forma de pagamento e status", () => {
    const { onConfirm } = renderForm();

    fireEvent.click(screen.getByText("Concluir e lançar no Financeiro"));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const sent = onConfirm.mock.calls[0]?.[0] as ConclusaoFinanceira;
    expect(sent).toEqual({
      valor: 220,
      formaPagamento: "pix",
      status: "pago",
    });
  });

  it("não confirma sem valor válido", () => {
    const { onConfirm } = renderForm({
      settings: settings({ valorConsultaBase: null }),
    });

    fireEvent.click(screen.getByText("Concluir e lançar no Financeiro"));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe um valor maior que zero.",
    );
  });

  it("volta sem confirmar ao clicar em Voltar", () => {
    const { onConfirm, onCancel } = renderForm();

    fireEvent.click(screen.getByText("Voltar"));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
