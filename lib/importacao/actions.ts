"use server";

import type { z } from "zod";
import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";

/** Importa os itens escolhidos (ver `servico.importarDoDespezzas`). */
export async function importarDoDespezzas(input: z.input<typeof servico.entradaImportacao>) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.importarDoDespezzas(user.id, input);
    refresh();
    return r;
  });
}
