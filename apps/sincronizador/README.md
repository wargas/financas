# Sincronizador

Serviço que mantém o espelho do Despezzas: copia do Despezzas para o banco do app as transações, contas e
cartões de cada usuário com credenciais cadastradas (tabelas
`despezzas_espelho_*`). O app lê dessas tabelas em vez de consultar a API a cada
tela. Ele volta para a API quando o espelho não cobre o período pedido ou passou
de `ESPELHO_VALIDADE_HORAS` sem sincronizar.

- Período espelhado: de 36 meses atrás até 24 meses à frente.
- Cada rodada troca tudo o que estava guardado do usuário, numa transação, e
  gasta poucas requisições (contas, cartões e um pedido de transações por ano).
- Falhas ficam em `despezzas_espelho_status`. O que já estava espelhado continua
  valendo.
- Quando uma rodada traz transações que não estavam no espelho (datadas dos
  últimos 45 dias, sem contar as futuras), o usuário recebe um aviso no WhatsApp,
  se configurou em Configurações. A primeira sincronização não avisa.
- Compra nova no cartão atualiza a fatura aberta daquele cartão (a calculada pela
  data da compra e pelos dias de fechamento e vencimento, a seguinte se a compra
  foi perto do fechamento, e a que estiver guardada como aberta). O aviso no
  WhatsApp mostra o valor novo.
- Depois de cada rodada, o sincronizador manda os alertas do WhatsApp que dependem da
  data, se o usuário ligou em Configurações (só entre 8h e 21h, e cada um uma
  vez só, guardado em `alerta_enviado`):
  - fatura com saldo a pagar que vence em até 3 dias, ou venceu há até 5, sem o
    pagamento marcado como pago no caixa;
  - projeção do saldo dos próximos 3 meses abaixo de R$ 1.000 ou negativa (uma
    vez por mês do menor saldo e por nível);
  - assinatura cobrada com valor diferente do cadastrado (1% ou mais), no
    último vencimento; a cobrança é reconhecida pelo "nome na fatura" da
    assinatura, pelo título aprendido no histórico do espelho ou por palavra em
    comum com o nome;
  - metas estouradas do mês atual e do anterior (uma vez por categoria e mês,
    guardado em `alerta_meta`; o app também avisa ao gravar um lançamento).
- No app, "Sincronizar agora" (em Contas e nos painéis de conciliação) faz uma
  rodada na hora para o próprio usuário. Salvar as credenciais também dispara uma.

Usa o domínio de `packages/core` (`@financas/core`) e não depende do Next: a
imagem nem o instala, e o ESLint barra imports de `next`, React, better-auth ou
do app (`@/...`) no core e aqui.

## Subir no servidor

Precisa de um `.env` na raiz do monorepo com `DATABASE_URL` e
`CREDENCIAIS_CHAVE` (as mesmas do app). `ESPELHO_INTERVALO_MIN` é opcional
(padrão 10). `APP_URL`, o endereço público do app, também é opcional: com ele,
os alertas levam o link da página.

```bash
docker compose -f apps/sincronizador/docker-compose.yml up -d --build
docker compose -f apps/sincronizador/docker-compose.yml logs -f
```

## Rodar localmente

```bash
bun run sincronizador                           # contínuo (da raiz)
bun --cwd apps/sincronizador run uma-vez        # uma rodada
```

## Deploy no Dokploy

O serviço roda no Dokploy (aplicação do projeto `financas`): build pelo
`apps/sincronizador/Dockerfile` com contexto na raiz do monorepo, e deploy
automático a cada push no `main` que mexa em `apps/sincronizador/`,
`packages/core/`, `package.json` ou `bun.lock`. As variáveis (`DATABASE_URL`,
`CREDENCIAIS_CHAVE`, `ESPELHO_INTERVALO_MIN`, `APP_URL`) ficam na aba
Environment do serviço.
