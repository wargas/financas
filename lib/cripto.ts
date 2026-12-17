import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Criptografia de segredos guardados no banco (ex.: credenciais do Despezzas):
// AES-256-GCM com a chave de CREDENCIAIS_CHAVE (32 bytes em base64). Formato
// guardado: "v1:<iv>:<tag>:<cifrado>", tudo em base64.

function chave() {
  const b64 = process.env.CREDENCIAIS_CHAVE;
  const k = b64 ? Buffer.from(b64, "base64") : null;
  if (!k || k.length !== 32)
    throw new Error(
      "CREDENCIAIS_CHAVE ausente ou inválida (32 bytes em base64). Gere com: openssl rand -base64 32",
    );
  return k;
}

export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const cifrado = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [
    "v1",
    iv.toString("base64"),
    c.getAuthTag().toString("base64"),
    cifrado.toString("base64"),
  ].join(":");
}

export function decifrar(guardado: string) {
  const [versao, iv, tag, cifrado] = guardado.split(":");
  if (versao !== "v1" || !iv || !tag || !cifrado)
    throw new Error("Segredo em formato desconhecido");
  const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    d.update(Buffer.from(cifrado, "base64")),
    d.final(),
  ]).toString("utf8");
}
