import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import type { EstadoAparelho } from "./notificacoes-regras";

export type { EstadoAparelho } from "./notificacoes-regras";
export {
  guardarTokenPush,
  lerTokenPushGuardado,
  limparTokenPushGuardado,
} from "./sessao";

export type ResultadoAtivacao =
  | { estado: "registrado"; token: string; plataforma: "ios" | "android" }
  | { estado: Exclude<EstadoAparelho, "registrado" | "nao_ativado"> };

/**
 * Avisos neste aparelho (pacote 10 — ver docs/decisoes.md).
 *
 * A permissão do sistema só é pedida quando o paciente toca em
 * "Ativar avisos neste aparelho" — nunca ao abrir o aplicativo. Com
 * a permissão aceita, o aparelho gera o registro de push do Expo e
 * a tela o envia para a API; é esse registro que a API usa para
 * mandar lembrete de consulta, refeição, metas e mensagem nova,
 * respeitando as preferências e o horário de silêncio.
 *
 * Ressalva declarada: gerar o registro exige o projeto do EAS
 * (`extra.eas.projectId` no app.json), que nasce com as contas das
 * lojas (pacotes 12–14). Sem ele — Expo Go e builds de hoje — a
 * permissão é pedida e as preferências salvam normalmente, mas o
 * estado fica "sem_projeto" e a tela diz isso com todas as letras,
 * sem fingir que o aviso já chega.
 */

/** Projeto do EAS declarado no app.json, quando existir. */
export function projectIdDoApp(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: unknown } }
    | undefined;
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof projectId === "string" && projectId ? projectId : null;
}

let canalPreparado = false;

/** Canal de avisos no Android + mostrar aviso com o aplicativo aberto. */
async function prepararAvisos(): Promise<void> {
  if (canalPreparado) return;
  canalPreparado = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("avisos", {
      name: "Avisos do SalgaApp",
      importance: AndroidImportance.DEFAULT,
    });
  }
}

/**
 * Pede a permissão (só aqui, a pedido do paciente) e gera o
 * registro de push deste aparelho. Não fala com a API: quem chama
 * registra o token lá e guarda a cópia local.
 */
export async function ativarAvisosNesteAparelho(): Promise<ResultadoAtivacao> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return { estado: "indisponivel" };
  }
  try {
    await prepararAvisos();
    const atual = await Notifications.getPermissionsAsync();
    const permissao =
      atual.status === "granted"
        ? atual
        : await Notifications.requestPermissionsAsync();
    if (permissao.status !== "granted") {
      return { estado: "permissao_negada" };
    }
    const projectId = projectIdDoApp();
    if (!projectId) {
      return { estado: "sem_projeto" };
    }
    const registro = await Notifications.getExpoPushTokenAsync({ projectId });
    return {
      estado: "registrado",
      token: registro.data,
      plataforma: Platform.OS,
    };
  } catch {
    return { estado: "indisponivel" };
  }
}

/** Permissão atual sem pedir nada (para a tela mostrar o estado). */
export async function permissaoDeAvisos(): Promise<
  "granted" | "denied" | "undetermined"
> {
  try {
    const atual = await Notifications.getPermissionsAsync();
    return atual.status === "granted"
      ? "granted"
      : atual.status === "denied"
        ? "denied"
        : "undetermined";
  } catch {
    return "undetermined";
  }
}
