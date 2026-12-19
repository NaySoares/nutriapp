import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { tema } from "../src/tema";

/**
 * Raiz da navegação (expo-router: cada arquivo em app/ vira uma tela).
 * Sem cabeçalho por enquanto — a tela inicial traz a própria marca.
 */
export default function LayoutRaiz() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: tema.cores.fundo },
        }}
      />
    </>
  );
}
