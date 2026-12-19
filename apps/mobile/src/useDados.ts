import { useCallback, useEffect, useRef, useState } from "react";
import { ErroApi } from "./api";

/**
 * Carregamento de uma tela do paciente: carregando → pronto ou erro
 * com mensagem amigável e "tentar de novo" (recarregar). Atualizar
 * puxando a tela mantém os dados na tela (atualizando=true) em vez de
 * voltar ao carregando cheio.
 */
export type EstadoDados<T> =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "pronto"; dados: T };

export function useDados<T>(carregar: () => Promise<T>): {
  estado: EstadoDados<T>;
  atualizando: boolean;
  recarregar: () => void;
  atualizar: () => void;
} {
  const [estado, setEstado] = useState<EstadoDados<T>>({
    tipo: "carregando",
  });
  const [atualizando, setAtualizando] = useState(false);
  const carregarRef = useRef(carregar);
  const montadoRef = useRef(true);

  useEffect(() => {
    carregarRef.current = carregar;
  }, [carregar]);

  /** Busca sem tocar no estado: quem chama aplica o resultado. */
  const buscar = useCallback(async (): Promise<EstadoDados<T>> => {
    try {
      return { tipo: "pronto", dados: await carregarRef.current() };
    } catch (erro) {
      // Erro da API já vem com mensagem amigável; o resto é genérico.
      return {
        tipo: "erro",
        mensagem:
          erro instanceof ErroApi
            ? erro.message
            : "Algo não saiu como esperado. Tente de novo daqui a pouco.",
      };
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    void buscar().then((resultado) => {
      if (montadoRef.current) setEstado(resultado);
    });
    return () => {
      montadoRef.current = false;
    };
  }, [buscar]);

  const recarregar = useCallback(() => {
    setEstado({ tipo: "carregando" });
    void buscar().then((resultado) => {
      if (montadoRef.current) setEstado(resultado);
    });
  }, [buscar]);

  const atualizar = useCallback(() => {
    setAtualizando(true);
    void buscar()
      .then((resultado) => {
        if (!montadoRef.current) return;
        // Falha ao atualizar mantém o que já está na tela.
        setEstado((anterior) =>
          resultado.tipo === "erro" && anterior.tipo === "pronto"
            ? anterior
            : resultado,
        );
      })
      .finally(() => {
        if (montadoRef.current) setAtualizando(false);
      });
  }, [buscar]);

  return { estado, atualizando, recarregar, atualizar };
}
