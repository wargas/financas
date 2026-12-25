"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { sincronizarUsuario } from "@/lib/espelho/sincronizar";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as despezzas from "./despezzas";

export async function salvarCredencialDespezzas(input: {
  token: string;
  secret: string;
}) {
  return executar(async () => {
    const user = await requireUser();
    const r = await despezzas.salvarCredencialDespezzas(user.id, input);
    // Monta o espelho já, sem esperar o próximo ciclo do serviço de sincronização.
    after(() => sincronizarUsuario(user.id));
    refresh();
    return r;
  });
}

export async function removerCredencialDespezzas() {
  return executar(async () => {
    const user = await requireUser();
    await despezzas.removerCredencialDespezzas(user.id);
    refresh();
  });
}
