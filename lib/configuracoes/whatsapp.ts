import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { notificacaoWhatsapp } from "@/lib/db/schema";
import { cifrar } from "@/lib/cripto";
import { ErroDeUsuario } from "@/lib/erros";
import { configuracaoWhatsapp, enviarTexto } from "@/lib/notificacoes/whatsapp";

/** O que a tela de configurações mostra (nunca a chave). */
export type ConfigWhatsapp = {
  tokenFinal: string;
  telefone: string;
  novasTransacoes: boolean;
  metasEstouradas: boolean;
  faturasVencendo: boolean;
  saldoBaixo: boolean;
  assinaturaMudou: boolean;
  atualizadoEm: string;
};

export async function configWhatsapp(
  userId: string,
): Promise<ConfigWhatsapp | null> {
  const [c] = await db
    .select({
      tokenFinal: notificacaoWhatsapp.tokenFinal,
      telefone: notificacaoWhatsapp.telefone,
      novasTransacoes: notificacaoWhatsapp.novasTransacoes,
      metasEstouradas: notificacaoWhatsapp.metasEstouradas,
      faturasVencendo: notificacaoWhatsapp.faturasVencendo,
      saldoBaixo: notificacaoWhatsapp.saldoBaixo,
      assinaturaMudou: notificacaoWhatsapp.assinaturaMudou,
      atualizadoEm: notificacaoWhatsapp.atualizadoEm,
    })
    .from(notificacaoWhatsapp)
    .where(eq(notificacaoWhatsapp.userId, userId));
  return c ? { ...c, atualizadoEm: c.atualizadoEm.toISOString() } : null;
}

/**
 * Número com DDI (aceita espaços, "+", "-" e parênteses, que são tirados) ou um
 * JID do WhatsApp: "…@lid", "…@s.whatsapp.net" ou um grupo "…@g.us".
 */
const telefone = z
  .string()
  .trim()
  .transform((v) => (v.includes("@") ? v : v.replace(/[\s()+-]/g, "")))
  .refine(
    (v) =>
      /^\d{10,15}$/.test(v) || /^[\w.-]+@(lid|s\.whatsapp\.net|g\.us)$/.test(v),
    "Informe o número com DDI (ex.: 5581999999999) ou o ID do WhatsApp (ex.: …@lid).",
  );

const entrada = z.object({
  /** Vazio mantém a chave já salva. */
  token: z.string().trim().max(300).optional(),
  telefone,
  novasTransacoes: z.boolean(),
  metasEstouradas: z.boolean().default(true),
  faturasVencendo: z.boolean().default(true),
  saldoBaixo: z.boolean().default(true),
  assinaturaMudou: z.boolean().default(true),
});

export async function salvarConfigWhatsapp(
  userId: string,
  input: z.input<typeof entrada>,
) {
  const avisos = entrada.parse(input);
  const { token, telefone } = avisos;
  const ligados = {
    novasTransacoes: avisos.novasTransacoes,
    metasEstouradas: avisos.metasEstouradas,
    faturasVencendo: avisos.faturasVencendo,
    saldoBaixo: avisos.saldoBaixo,
    assinaturaMudou: avisos.assinaturaMudou,
  };
  const atualizadoEm = new Date();
  if (token) {
    const valores = {
      tokenCifrado: cifrar(token),
      tokenFinal: token.slice(-4),
      telefone,
      ...ligados,
      atualizadoEm,
    };
    await db
      .insert(notificacaoWhatsapp)
      .values({ userId, ...valores })
      .onDuplicateKeyUpdate({ set: valores });
    return;
  }
  const r = await db
    .update(notificacaoWhatsapp)
    .set({ telefone, ...ligados, atualizadoEm })
    .where(eq(notificacaoWhatsapp.userId, userId));
  if (r[0].affectedRows === 0)
    throw new ErroDeUsuario("Informe a chave da API do WhatsApp.");
}

export async function removerConfigWhatsapp(userId: string) {
  await db
    .delete(notificacaoWhatsapp)
    .where(eq(notificacaoWhatsapp.userId, userId));
}

/** Manda uma mensagem de teste com a configuração salva. */
export async function testarWhatsapp(userId: string) {
  const config = await configuracaoWhatsapp(userId);
  if (!config)
    throw new ErroDeUsuario("Salve a configuração do WhatsApp primeiro.");
  await enviarTexto(
    config.token,
    config.telefone,
    "*Finanças*: notificações pelo WhatsApp funcionando. Você vai receber os avisos ligados em Configurações (transações novas no Despezzas, metas estouradas, faturas para pagar, saldo baixo e assinatura com outro valor).",
  );
}
