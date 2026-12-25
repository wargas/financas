# Espelho do Despezzas

Serviço que copia do Despezzas para o banco do app as transações, contas e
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
- No app, "Sincronizar agora" (em Contas e nos painéis de conciliação) faz uma
  rodada na hora para o próprio usuário. Salvar as credenciais também dispara uma.

## Subir no servidor

Precisa de um `.env` na raiz do repositório com `DATABASE_URL` e
`CREDENCIAIS_CHAVE` (as mesmas do app). `ESPELHO_INTERVALO_MIN` é opcional
(padrão 10).

```bash
docker compose -f espelho/docker-compose.yml up -d --build
docker compose -f espelho/docker-compose.yml logs -f
```

## Rodar localmente

```bash
bun --preload ./espelho/preload.ts ./espelho/worker.ts --uma-vez
```

## Deploy no Dokploy

O serviço roda no Dokploy como a aplicação `espelho` do projeto `financas`: build
pelo `espelho/Dockerfile` (contexto na raiz), com deploy automático a cada push no
`main` que mexa em `espelho/`, `lib/`, `package.json`, `bun.lock` ou
`tsconfig.json`. As variáveis (`DATABASE_URL`, `CREDENCIAIS_CHAVE`,
`ESPELHO_INTERVALO_MIN`) ficam na aba Environment do serviço.
