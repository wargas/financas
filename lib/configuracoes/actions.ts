"use server";

import { refresh } from "next/cache";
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
