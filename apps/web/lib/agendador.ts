import "server-only";
import { after } from "next/server";
import { definirAgendadorDepois } from "@financas/core/notificacoes/metas";

// O core agenda trabalho para depois da resposta (ex.: o aviso de meta estourada)
// sem depender do Next: aqui o app entrega o after() a ele. Importado por
// lib/resultado.ts, por onde passam as actions, a API e o MCP.
definirAgendadorDepois(after);
