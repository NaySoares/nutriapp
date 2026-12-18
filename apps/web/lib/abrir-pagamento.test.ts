// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  abrirAbaPagamento,
  fecharAbaPagamento,
  navegarAbaPagamento,
} from "./abrir-pagamento";

function abaFalsa() {
  return {
    closed: false,
    opener: {} as unknown,
    document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
    location: { replace: vi.fn() },
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("abrir-pagamento", () => {
  it("abre aba em branco no clique, anula o opener e escreve o aviso provisório", () => {
    const aba = abaFalsa();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(aba as unknown as Window);

    const resultado = abrirAbaPagamento();

    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(resultado).toBe(aba);
    expect(aba.opener).toBeNull();
    expect(aba.document.write).toHaveBeenCalledWith(
      expect.stringContaining('name="referrer" content="no-referrer"'),
    );
    expect(aba.document.write).toHaveBeenCalledWith(
      expect.stringContaining("Abrindo a página de pagamento"),
    );
  });

  it("retorna null quando o navegador bloqueia a nova aba", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(abrirAbaPagamento()).toBeNull();
  });

  it("navega a aba provisória para a URL da cobrança com replace", () => {
    const aba = abaFalsa();
    expect(
      navegarAbaPagamento(
        aba as unknown as Window,
        "https://asaas.com/fatura/abc",
      ),
    ).toBe(true);
    expect(aba.location.replace).toHaveBeenCalledWith(
      "https://asaas.com/fatura/abc",
    );
  });

  it("não navega aba bloqueada ou fechada (quem chama mostra o link)", () => {
    const aba = abaFalsa();
    aba.closed = true;
    expect(navegarAbaPagamento(null, "https://asaas.com/fatura/abc")).toBe(
      false,
    );
    expect(
      navegarAbaPagamento(
        aba as unknown as Window,
        "https://asaas.com/fatura/abc",
      ),
    ).toBe(false);
    expect(aba.location.replace).not.toHaveBeenCalled();
  });

  it("fecha a aba provisória só se ela ainda estiver aberta", () => {
    const aba = abaFalsa();
    fecharAbaPagamento(aba as unknown as Window);
    expect(aba.close).toHaveBeenCalledTimes(1);
    fecharAbaPagamento(aba as unknown as Window);
    fecharAbaPagamento(null);
    expect(aba.close).toHaveBeenCalledTimes(1);
  });
});
