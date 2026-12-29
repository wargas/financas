"use server";

import { refresh } from "next/cache";
import { ErroDeUsuario, executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import { estadoEspelho } from "@financas/core/espelho/leitura";
import { sincronizarUsuario } from "@financas/core/espelho/sincronizar";

/** Situação do espelho do Despezzas do usuário (null se nunca sincronizou). */
export async function lerEstadoEspelho() {
  return executar(async () => {
    const user = await requireUser();
    return estadoEspelho(user.id);
  });
}

/** Sincroniza o espelho do usuário agora, sem esperar o serviço. */
export async function sincronizarAgora() {
  return executar(async () => {
    const user = await requireUser();
    const r = await sincronizarUsuario(user.id);
    if (!r.ok) throw new ErroDeUsuario(r.erro);
    refresh();
    return estadoEspelho(user.id);
  });
}
