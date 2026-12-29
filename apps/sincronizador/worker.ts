// Serviço de sincronização do espelho do Despezzas (ver lib/espelho). A cada
// ESPELHO_INTERVALO_MIN minutos copia, para cada usuário com credenciais, as
// transações, contas e cartões do Despezzas para as tabelas despezzas_espelho_*,
// e manda os alertas do WhatsApp que dependem da data (lib/notificacoes/alertas).
//
//   bun --preload ./espelho/preload.ts ./espelho/worker.ts           (contínuo)
//   bun --preload ./espelho/preload.ts ./espelho/worker.ts --uma-vez (uma rodada)
//
// Precisa de DATABASE_URL e CREDENCIAIS_CHAVE (as mesmas do app). Com APP_URL (o
// endereço público do app), os alertas levam o link da página.

import { writeFile } from "node:fs/promises";
import {
  sincronizarUsuario,
  usuariosComCredenciais,
} from "@financas/core/espelho/sincronizar";
import { verificarAlertas } from "@financas/core/notificacoes/alertas";

const INTERVALO_MS = Number(process.env.ESPELHO_INTERVALO_MIN || 10) * 60_000;
/** Arquivo tocado a cada rodada; o healthcheck do Docker confere a idade dele. */
const ARQUIVO_VIVO = process.env.ESPELHO_ARQUIVO_VIVO || "/tmp/espelho-vivo";
const umaVez = process.argv.includes("--uma-vez");

let parar = false;
let acordar: (() => void) | null = null;
for (const sinal of ["SIGTERM", "SIGINT"] as const)
  process.on(sinal, () => {
    log(`${sinal} recebido, encerrando`);
    parar = true;
    acordar?.();
  });

function log(msg: string) {
  console.log(`${new Date().toISOString()} ${msg}`);
}

async function rodada() {
  const usuarios = await usuariosComCredenciais();
  let falhas = 0;
  for (const userId of usuarios) {
    if (parar) break;
    const r = await sincronizarUsuario(userId);
    if (r.ok) {
      const aviso =
        r.novas === 0
          ? ""
          : r.erroNotificacao
            ? `, ${r.novas} nova(s), aviso falhou: ${r.erroNotificacao}`
            : `, ${r.novas} nova(s)${r.notificado ? ", aviso enviado" : ""}`;
      const faturas = r.erroFaturas
        ? `, faturas falharam: ${r.erroFaturas}`
        : r.faturas
          ? `, ${r.faturas} fatura(s) atualizada(s)`
          : "";
      log(
        `usuário ${userId.slice(0, 8)}: ${r.transacoes} transações, ${r.contas} contas, ${r.cartoes} cartões (${r.de}..${r.ate}) em ${r.ms} ms${aviso}${faturas}`,
      );
    } else {
      falhas++;
      log(`usuário ${userId.slice(0, 8)}: falhou em ${r.ms} ms: ${r.erro}`);
    }
    // Alertas que dependem da data (fatura vencendo, saldo baixo), com os dados recém-copiados.
    try {
      const a = await verificarAlertas(userId);
      if (a.faturas || a.saldo || a.metas || a.assinaturas)
        log(
          `usuário ${userId.slice(0, 8)}: alertas enviados (${a.faturas} fatura(s), ${a.saldo} de saldo, ${a.metas} meta(s), ${a.assinaturas} assinatura(s))`,
        );
    } catch (e) {
      log(
        `usuário ${userId.slice(0, 8)}: alertas falharam: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  await writeFile(ARQUIVO_VIVO, new Date().toISOString()).catch(() => {});
  return { usuarios: usuarios.length, falhas };
}

log(
  umaVez
    ? "sincronizando uma vez"
    : `sincronizando a cada ${INTERVALO_MS / 60_000} min`,
);
while (!parar) {
  try {
    const r = await rodada();
    log(`rodada concluída: ${r.usuarios} usuário(s), ${r.falhas} falha(s)`);
    if (umaVez) process.exitCode = r.falhas ? 1 : 0;
  } catch (e) {
    log(`rodada falhou: ${e instanceof Error ? e.message : String(e)}`);
    if (umaVez) process.exitCode = 1;
  }
  if (umaVez) break;
  await new Promise<void>((ok) => {
    acordar = ok;
    setTimeout(ok, INTERVALO_MS);
  });
}
process.exit();
