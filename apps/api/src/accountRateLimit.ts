/**
 * Limite por conta (e-mail alvo), complementar ao limite por IP de
 * `rateLimit.ts` (achado M4 do relatório de segurança): força bruta
 * distribuída contra UMA conta — vários IPs, poucas tentativas cada —
 * não é travada pelo limite por IP, então o balde aqui é o e-mail
 * tentado, não a origem.
 *
 * Bloqueio progressivo: ao atingir `maxTentativas`, a conta fica
 * bloqueada por `bloqueioBaseMs`; cada bloqueio seguinte dobra a
 * duração até `bloqueioMaxMs`. O bloqueio nunca é permanente e nunca
 * se estende sozinho: tentativas durante o bloqueio não contam nem
 * renovam o prazo (só uma nova falha DEPOIS do fim do bloqueio gera o
 * próximo, mais longo). Sem atividade por `janelaMs`, o histórico é
 * esquecido (contador e nível de bloqueio zeram) — quem errou a senha
 * algumas vezes de manhã não carrega o nível à noite. Sucesso
 * (senha correta) apaga o histórico na hora.
 *
 * A chave é o e-mail normalizado, exista a conta ou não: e-mail
 * inexistente bloqueia exatamente igual, então a resposta de limite
 * não revela se a conta existe (anti-enumeração).
 *
 * Store em memória, como o limite por IP: uma única instância, sem
 * Redis. Reiniciar a API zera os baldes — aceitável para o piloto
 * (o limite por IP continua valendo).
 */

export type AccountRateLimitConfig = {
  /** Tentativas/falhas que disparam o bloqueio. */
  maxTentativas: number;
  /** Duração do primeiro bloqueio. */
  bloqueioBaseMs: number;
  /** Teto da duração do bloqueio (o dobro para de crescer aqui). */
  bloqueioMaxMs: number;
  /** Sem atividade por este tempo, o histórico da conta é esquecido. */
  janelaMs: number;
  /**
   * Login: depois do bloqueio, UMA nova falha já rebloqueia (dobrado)
   * — o contador fica no teto. E-mail (reset/reenvio): o contador
   * zera ao bloquear, então cada janela permite `maxTentativas`
   * pedidos novos antes do próximo bloqueio, mais longo.
   */
  manterContadorAposBloqueio: boolean;
};

/**
 * Login: 5 falhas por conta disparam bloqueio de 1 min, dobrando a
 * cada nova falha após o fim do bloqueio (2, 4, 8, ... até 60 min).
 * Um atacante distribuído consegue no máximo ~5 + 1 tentativa por
 * janela de bloqueio; o dono que lembra a senha entra assim que o
 * bloqueio corrente acaba e o sucesso zera tudo.
 */
export const LOGIN_ACCOUNT_LIMIT: AccountRateLimitConfig = {
  maxTentativas: 5,
  bloqueioBaseMs: 60_000,
  bloqueioMaxMs: 60 * 60_000,
  janelaMs: 60 * 60_000,
  manterContadorAposBloqueio: true,
};

/**
 * Pedidos de e-mail por conta alvo (recuperação de senha e reenvio de
 * verificação, em baldes separados): 3 pedidos disparam bloqueio de
 * 15 min, dobrando até 2 h. Acima do limite o pedido é ignorado em
 * silêncio, com a mesma resposta genérica de sempre — bombardear a
 * caixa de alguém a partir de vários IPs para de funcionar, sem
 * revelar se o e-mail existe.
 */
export const EMAIL_ACCOUNT_LIMIT: AccountRateLimitConfig = {
  maxTentativas: 3,
  bloqueioBaseMs: 15 * 60_000,
  bloqueioMaxMs: 2 * 60 * 60_000,
  janelaMs: 60 * 60_000,
  manterContadorAposBloqueio: false,
};

/** Teto de chaves guardadas: acima disso, entradas velhas são varridas. */
const MAX_CHAVES = 10_000;

type EstadoConta = {
  tentativas: number;
  nivelBloqueio: number;
  bloqueadoAte: number;
  ultimaAtividadeEm: number;
};

export type AccountRateLimitStatus =
  | { bloqueado: false }
  | { bloqueado: true; retryAfterMs: number };

export class AccountRateLimiter {
  private readonly estados = new Map<string, EstadoConta>();

  /**
   * `agora` é injetável para os testes serem determinísticos (sem
   * depender de relógio real nem de timers).
   */
  constructor(
    private readonly config: AccountRateLimitConfig,
    private readonly agora: () => number = Date.now
  ) {}

  /** A conta está bloqueada agora? Não registra tentativa. */
  verificar(chave: string): AccountRateLimitStatus {
    const estado = this.estadoVigente(chave);
    if (!estado) return { bloqueado: false };
    const restante = estado.bloqueadoAte - this.agora();
    return restante > 0
      ? { bloqueado: true, retryAfterMs: restante }
      : { bloqueado: false };
  }

  /**
   * Registra uma tentativa/falha. Chamadas durante o bloqueio são
   * ignoradas: o prazo não se estende (senão um atacante manteria a
   * conta do dono bloqueada para sempre só martelando).
   */
  registrarTentativa(chave: string): void {
    const agora = this.agora();
    let estado = this.estadoVigente(chave);
    if (estado && estado.bloqueadoAte > agora) return;
    if (!estado) {
      this.varrerSeNecessario();
      estado = {
        tentativas: 0,
        nivelBloqueio: 0,
        bloqueadoAte: 0,
        ultimaAtividadeEm: agora,
      };
      this.estados.set(chave, estado);
    }
    estado.tentativas += 1;
    estado.ultimaAtividadeEm = agora;
    if (estado.tentativas >= this.config.maxTentativas) {
      const duracao = Math.min(
        this.config.bloqueioBaseMs * 2 ** estado.nivelBloqueio,
        this.config.bloqueioMaxMs
      );
      estado.bloqueadoAte = agora + duracao;
      estado.nivelBloqueio += 1;
      if (!this.config.manterContadorAposBloqueio) estado.tentativas = 0;
    }
  }

  /** Sucesso (ex.: senha correta): apaga o histórico da conta. */
  registrarSucesso(chave: string): void {
    this.estados.delete(chave);
  }

  /**
   * Estado da chave, esquecendo o histórico se ficou `janelaMs` sem
   * atividade e não está bloqueado. A expiração é preguiçosa (na
   * leitura), sem timer.
   */
  private estadoVigente(chave: string): EstadoConta | undefined {
    const estado = this.estados.get(chave);
    if (!estado) return undefined;
    const agora = this.agora();
    if (
      estado.bloqueadoAte <= agora &&
      agora - estado.ultimaAtividadeEm > this.config.janelaMs
    ) {
      this.estados.delete(chave);
      return undefined;
    }
    return estado;
  }

  /**
   * Proteção de memória contra chaves forjadas em massa (e-mails
   * aleatórios): ao passar do teto, remove entradas expiradas e, se
   * ainda assim passar, as mais antigas (ordem de inserção do Map).
   * Entradas bloqueadas nunca são removidas pela varredura de
   * expiradas; só caem no corte por idade se o mapa seguir gigante.
   */
  private varrerSeNecessario(): void {
    if (this.estados.size < MAX_CHAVES) return;
    const agora = this.agora();
    for (const [chave, estado] of this.estados) {
      if (
        estado.bloqueadoAte <= agora &&
        agora - estado.ultimaAtividadeEm > this.config.janelaMs
      ) {
        this.estados.delete(chave);
      }
    }
    for (const chave of this.estados.keys()) {
      if (this.estados.size < MAX_CHAVES) break;
      this.estados.delete(chave);
    }
  }
}
