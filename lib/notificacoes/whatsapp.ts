import "server-only";

import axios from "axios";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { notificacaoWhatsapp } from "@/lib/db/schema";
import { decifrar } from "@/lib/cripto";
import { ErroDeUsuario } from "@/lib/erros";

// Envio de mensagens pelo WhatsApp com a API wuzapi (POST /chat/send/text). A
// autenticação é o header `token` (o esquema "ApiKeyAuth" da especificação), com
// a chave que cada usuário cadastra em Configurações.

const URL_ENVIO =
  process.env.WHATSAPP_API_URL || "https://wa.deltex.com.br/chat/send/text";

/** Limite de tamanho por mensagem (o WhatsApp aceita bem mais; aqui é para ficar legível). */
export const MAX_CARACTERES = 3500;

/** Envia `texto` para `telefone`. Lança ErroDeUsuario com uma mensagem legível. */
export async function enviarTexto(
  token: string,
  telefone: string,
  texto: string,
) {
  try {
    const { data } = await axios.post<{ success?: boolean; error?: string }>(
      URL_ENVIO,
      { Phone: telefone, Body: texto.slice(0, MAX_CARACTERES) },
      {
        timeout: 20_000,
        headers: { token, "Content-Type": "application/json" },
      },
    );
    if (data && data.success === false)
      throw new ErroDeUsuario(
        `O WhatsApp recusou a mensagem${data.error ? `: ${data.error}` : "."}`,
      );
  } catch (e) {
    if (e instanceof ErroDeUsuario) throw e;
    if (axios.isAxiosError(e)) {
      const status = e.response?.status;
      const detalhe = (e.response?.data as { error?: string } | undefined)
        ?.error;
      if (status === 401 || status === 403)
        throw new ErroDeUsuario("Chave da API do WhatsApp inválida.");
      if (status)
        throw new ErroDeUsuario(
          `A API do WhatsApp respondeu com erro ${status}${detalhe ? `: ${detalhe}` : "."}`,
        );
      throw new ErroDeUsuario("Não foi possível conectar à API do WhatsApp.");
    }
    throw e;
  }
}

/** Configuração de notificação do usuário, com a chave já decifrada (null se não houver). */
export async function configuracaoWhatsapp(userId: string) {
  const [c] = await db
    .select()
    .from(notificacaoWhatsapp)
    .where(eq(notificacaoWhatsapp.userId, userId));
  if (!c) return null;
  return {
    token: decifrar(c.tokenCifrado),
    telefone: c.telefone,
    novasTransacoes: c.novasTransacoes,
    metasEstouradas: c.metasEstouradas,
    faturasVencendo: c.faturasVencendo,
    saldoBaixo: c.saldoBaixo,
    assinaturaMudou: c.assinaturaMudou,
  };
}
