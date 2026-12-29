# Finanças

Planejador anual de finanças pessoais (metas mensais de gasto por categoria),
integrado ao Despezzas. Monorepo com workspaces do Bun:

| Pasta                 | Pacote                    | O que é                                                                 |
| --------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `apps/web`            | `@financas/web`           | App Next (páginas, componentes, server actions, auth, API e servidor MCP) |
| `apps/sincronizador`  | `@financas/sincronizador` | Serviço em Docker: espelho do Despezzas e alertas do WhatsApp           |
| `packages/core`       | `@financas/core`          | Domínio: banco (drizzle), regras, consultas, serviços e notificações    |

O `core` não depende do Next (o ESLint barra imports de `next`, React,
better-auth e do app nele e no sincronizador). O que precisa do Next fica no
`apps/web`: `"use server"`, `refresh()`, sessão e o `after()`, que o app entrega
ao core em `apps/web/lib/agendador.ts`.

## Desenvolvimento

O `.env` fica na raiz (veja `.env.example`). O Next lê o `.env` da pasta do app,
então crie um link uma vez: `ln -s ../../.env apps/web/.env`.

```bash
bun install
bun run dev            # app em http://localhost:3000
bun run sincronizador  # serviço do espelho
bun test               # testes (do core)
bun run typecheck
bun run lint
bun run db:push        # schema em packages/core/db/schema.ts
```

Imports: no app, `@/...` é o próprio `apps/web` e `@financas/core/...` é o
domínio; dentro do core, imports relativos.
