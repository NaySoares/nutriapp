// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { PatientRecord } from "@salgaapp/shared";
import { FormsNewPatient } from "./forms-patient";

const { apiMock, toastMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  toastMock: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

function patientRecord(
  overrides: Partial<PatientRecord> = {},
): PatientRecord {
  return {
    id: "patient-1",
    cpf: "12345678901",
    nutricionistaId: "owner-id",
    nome: "Maria Silva",
    dataNascimento: "20/05/1990",
    sexo: "F",
    contato: "maria@example.com",
    email: "maria@example.com",
    telefone: "91988887777",
    metaPesoKg: null,
    metaPesoData: null,
    arquivadoEm: null,
    status: "ativo",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === "/patients") return { paciente: patientRecord() };
    if (url === "/patients/patient-1")
      return { paciente: patientRecord({ nome: "Maria Souza" }) };
    throw new Error(`URL não mockada: ${url}`);
  });
});

function preencherCadastro() {
  fireEvent.change(screen.getByLabelText(/Nome do Paciente/), {
    target: { value: "Ana Souza" },
  });
  fireEvent.change(screen.getByLabelText(/Contato Principal/), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("CPF"), {
    target: { value: "12345678901" },
  });
  fireEvent.change(screen.getByPlaceholderText("email@exemplo.com"), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Telefone"), {
    target: { value: "11999998888" },
  });
}

describe("FormsNewPatient — cadastro", () => {
  it("envia o POST com CPF, e-mail e telefone preenchidos", async () => {
    const onClose = vi.fn();
    render(<FormsNewPatient onClose={onClose} />);
    preencherCadastro();

    fireEvent.click(screen.getByRole("button", { name: /Salvar paciente/ }));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/patients", {
        method: "POST",
        data: {
          nome: "Ana Souza",
          dataNascimento: new Date().toLocaleDateString("pt-BR"),
          sexo: "M",
          contato: "ana@example.com",
          status: "ativo",
          cpf: "12345678901",
          email: "ana@example.com",
          telefone: "11999998888",
        },
      });
    });
    expect(toastMock.success).toHaveBeenCalledWith(
      "Paciente cadastrado com sucesso.",
    );
    expect(onClose).toHaveBeenCalled();
  });
});

describe("FormsNewPatient — edição", () => {
  it("abre preenchido com os dados do paciente", () => {
    render(
      <FormsNewPatient
        data={patientRecord()}
        onClose={() => {}}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Editar paciente" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome do Paciente/)).toHaveValue(
      "Maria Silva",
    );
    expect(screen.getByLabelText(/Data de Nascimento/)).toHaveValue(
      "1990-05-20",
    );
    expect(screen.getByLabelText(/Sexo/)).toHaveValue("F");
    expect(screen.getByLabelText("CPF")).toHaveValue("123.456.789-01");
    expect(screen.getByLabelText(/Contato Principal/)).toHaveValue(
      "maria@example.com",
    );
    expect(screen.getByPlaceholderText("email@exemplo.com")).toHaveValue(
      "maria@example.com",
    );
    expect(screen.getByLabelText("Telefone")).toHaveValue("(91) 98888-7777");
  });

  it("envia o PATCH só com o que mudou e devolve o paciente atualizado", async () => {
    const onClose = vi.fn();
    const onCreated = vi.fn();
    render(
      <FormsNewPatient
        data={patientRecord()}
        onClose={onClose}
        onCreated={onCreated}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Nome do Paciente/), {
      target: { value: "Maria Souza" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/patients/patient-1", {
        method: "PATCH",
        data: { nome: "Maria Souza" },
      });
    });
    expect(toastMock.success).toHaveBeenCalledWith(
      "Dados do paciente atualizados.",
    );
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ nome: "Maria Souza" }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("limpar o e-mail envia null no PATCH", async () => {
    render(
      <FormsNewPatient data={patientRecord()} onClose={() => {}} />,
    );

    fireEvent.change(screen.getByPlaceholderText("email@exemplo.com"), {
      target: { value: "" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/patients/patient-1", {
        method: "PATCH",
        data: { email: null },
      });
    });
  });

  it("sem mudanças, não chama a API e só fecha", async () => {
    const onClose = vi.fn();
    render(
      <FormsNewPatient data={patientRecord()} onClose={onClose} />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });

  it("digitar o ano 2002 no teclado não é reescrito no meio (regressão)", async () => {
    // Bug de 2026-12-20: o estado era um Date; ao digitar o "2" de
    // 2002 o navegador emite "0002-05-20", o JS convertia ano 2 para
    // 1902 e o campo controlado era reescrito, quebrando a digitação
    // de qualquer ano 2xxx. O estado agora é a string do input.
    const onClose = vi.fn();
    render(
      <FormsNewPatient data={patientRecord()} onClose={onClose} />,
    );
    const campo = screen.getByLabelText(/Data de Nascimento/);
    expect(campo).toHaveValue("1990-05-20");

    for (const intermediario of [
      "0002-05-20",
      "0020-05-20",
      "0200-05-20",
      "2002-05-20",
    ]) {
      fireEvent.change(campo, { target: { value: intermediario } });
      expect(campo).toHaveValue(intermediario);
    }

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );
    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/patients/patient-1", {
        method: "PATCH",
        data: { dataNascimento: "20/05/2002" },
      });
    });
  });

  it("ano pela metade não salva como nascimento", async () => {
    render(
      <FormsNewPatient data={patientRecord()} onClose={() => {}} />,
    );
    fireEvent.change(screen.getByLabelText(/Data de Nascimento/), {
      target: { value: "0002-05-20" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );
    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith(
        "Informe a data de nascimento completa.",
      );
    });
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });

  it("data de nascimento no futuro bloqueia o envio", async () => {
    const amanha = new Date(Date.now() + 86400000)
      .toLocaleDateString("en-CA");
    render(
      <FormsNewPatient data={patientRecord()} onClose={() => {}} />,
    );

    fireEvent.change(screen.getByLabelText(/Data de Nascimento/), {
      target: { value: amanha },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    );

    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith(
        "A data de nascimento não pode ser no futuro.",
      );
    });
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });
});
