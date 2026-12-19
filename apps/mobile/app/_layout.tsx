import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { ProvedorAutenticacao } from "../src/autenticacao";
import { tema } from "../src/tema";

/**
 * Raiz da navegação (expo-router: cada arquivo em app/ vira uma tela).
 * Sem cabeçalho — as telas trazem a própria marca. O provedor de
 * autenticação guarda a sessão do paciente (armazenamento seguro) e
 * o perfil/vínculo para todas as telas.
 */
export default function LayoutRaiz() {
  return (
    <ProvedorAutenticacao>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: tema.cores.fundo },
        }}
      />
    </ProvedorAutenticacao>
  );
}
