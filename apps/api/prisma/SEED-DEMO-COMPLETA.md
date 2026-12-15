# Seed demo completa (TEMPORÁRIA — será deletada)

Seed isolada que cria **uma nutricionista fictícia nova** com a conta
"em uso há meses", para navegar e testar o SalgaApp inteiro (inclusive
o envio do plano alimentar por e-mail) sem tocar nos dados das contas
de demonstração do seed principal. Não está ligada ao `seed.ts` e não
deve virar permanente.

A conta criada é a **Dra. Marina Duarte**
(`marina.demo@salgaapp.local`), com:

- configuração completa do consultório (expediente, valores, lembretes
  com canal e-mail/ambos);
- assinatura ativa do plano único (R$ 35/mês), com cobranças pagas dos
  últimos meses e a próxima pendente — sem IDs do Asaas, então nada
  tenta sincronizar com o gateway;
- 10 pacientes (ativos, retorno pendente, inativo e um arquivado),
  prontuários, séries de medições com evolução, agenda passada e
  futura (consultório, online e hospital), catálogo próprio
  (alimentos, receitas, alérgicos), 2 planos modelo publicados e
  planos de 6 pacientes com substitutos, financeiro com histórico
  (pagos, pendentes e vencidos), despesas recorrentes, notificações,
  lembretes, consentimento e auditoria;
- **2 pacientes sem e-mail** (Camila Ferraz e Marcos Vinícius Prado),
  de propósito, para testar o bloqueio do botão de enviar plano;
- nenhuma sessão/token criado.

Todas as datas são relativas ao dia em que a seed roda (conta criada
há ~8 meses) e os IDs são determinísticos: rodar de novo atualiza os
dados de demonstração sem duplicar, preservando a senha da conta e o
contato/e-mail/telefone dos pacientes.

## Como rodar

Pré-requisitos: banco local de desenvolvimento no ar, migrations
aplicadas e `DATABASE_URL` no `.env` da API (o mesmo usado pelo seed
principal). Na raiz do repositório:

```bash
# Com senha escolhida por você (mínimo 12 caracteres):
ALLOW_SEED=true NODE_ENV=development SEED_DEMO_COMPLETA_PASSWORD='troque-esta-senha-123' \
  pnpm --filter @salgaapp/api seed:demo-completa

# Ou sem a variável: a senha é gerada aleatória e impressa uma única
# vez no terminal, só se a conta for criada nesta execução.
ALLOW_SEED=true NODE_ENV=development \
  pnpm --filter @salgaapp/api seed:demo-completa
```

As guardas são as mesmas do seed principal: sem `ALLOW_SEED=true` ou
com `NODE_ENV` diferente de `development`/`test`, a seed recusa rodar.
Se a conta já existir, a senha **não** é redefinida (a seed nem conhece
a senha atual).

## Login

- **E-mail:** `marina.demo@salgaapp.local`
- **Senha:** a de `SEED_DEMO_COMPLETA_PASSWORD`, ou a gerada e impressa
  na primeira execução.

## Receber o plano de um paciente no seu e-mail real

Os pacientes têm e-mails fictícios (`@example.local`) ou nenhum
e-mail. Para testar o envio de verdade:

1. Entre com a conta da Marina e abra a ficha de um paciente com plano
   (ex.: Helena Vasques).
2. Na ficha do paciente, edite o cadastro e troque o e-mail dela pelo
   seu e-mail real; salve.
3. Abra o plano da paciente e use o envio por e-mail — a mensagem vai
   para o endereço que você acabou de cadastrar.

Rodar a seed de novo **não** desfaz essa troca: contato, e-mail e
telefone dos pacientes são preservados nas atualizações. (O restante
dos dados de demonstração volta ao estado da seed.)

## Como limpar (apagar os dados)

```bash
ALLOW_SEED=true NODE_ENV=development \
  pnpm --filter @salgaapp/api seed:demo-completa -- --limpar
```

Apaga só os dados dessa nutricionista (conta incluída), na ordem das
chaves estrangeiras: notificações, lembretes, financeiro, medições,
planos, receitas e alimentos criados por ela, alérgicos dela, agenda,
pacientes, assinatura, consentimento e auditoria. Se alguma receita
de outra pessoa estiver usando um alimento criado por ela, a limpeza
para sem apagar nada e avisa — remova esses usos antes.

## Como deletar a seed depois

1. Rode a limpeza acima (`--limpar`) em cada banco onde ela foi usada.
2. Delete os arquivos:
   - `apps/api/prisma/seed-demo-completa.ts`
   - `apps/api/prisma/seed-demo-completa.test.ts`
   - `apps/api/prisma/SEED-DEMO-COMPLETA.md` (este arquivo)
3. Remova o script `seed:demo-completa` de `apps/api/package.json`.
