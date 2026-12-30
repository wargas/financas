"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { sincronizarUsuario } from "@financas/core/espelho/sincronizar";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as despezzas from "@financas/core/configuracoes/despezzas";
import * as preferencias from "@financas/core/configuracoes/preferencias";
import * as whatsapp from "@financas/core/configuracoes/whatsapp";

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

export async function salvarConfigWhatsapp(input: {
  token?: string;
  telefone: string;
  novasTransacoes: boolean;
  metasEstouradas: boolean;
  faturasVencendo: boolean;
  saldoBaixo: boolean;
  assinaturaMudou: boolean;
}) {
  return executar(async () => {
    const user = await requireUser();
    await whatsapp.salvarConfigWhatsapp(user.id, input);
    refresh();
  });
}

export async function removerConfigWhatsapp() {
  return executar(async () => {
    const user = await requireUser();
    await whatsapp.removerConfigWhatsapp(user.id);
    refresh();
  });
}

export async function testarWhatsapp() {
  return executar(async () => {
    const user = await requireUser();
    await whatsapp.testarWhatsapp(user.id);
  });
}

export async function salvarPreferencias(input: { janelaConciliacao: number }) {
  return executar(async () => {
    const user = await requireUser();
    await preferencias.salvarPreferencias(user.id, input);
    refresh();
  });
}
