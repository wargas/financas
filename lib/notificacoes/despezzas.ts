import "server-only";

import type { DespezzasTransacao } from "@/lib/despezzas";
import type { FaturaAtualizada } from "@/lib/faturas/despezzas";
import { formatarBRL } from "@/lib/format";
import { configuracaoWhatsapp, enviarTexto } from "./whatsapp";

// Aviso de transações novas no Despezzas, mandado depois de cada sincronização
// do espelho que traga alguma (ver lib/espelho/sincronizar.ts).

/** Linhas listadas por mensagem; o resto vira "+N outras". */
const MAX_LINHAS = 15;

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function mensagemNovasTransacoes(
  novas: DespezzasTransacao[],
  faturas: FaturaAtualizada[] = [],
) {
  const ordenadas = [...novas].sort(
    (a, b) => b.date.localeCompare(a.date) || b.total - a.total,
  );
  const titulo =
    novas.length === 1
      ? "*Despezzas: 1 transação nova*"
      : `*Despezzas: ${novas.length} transações novas*`;
  const linhas = ordenadas.slice(0, MAX_LINHAS).map((t) => {
    const valor = formatarBRL(t.total / 100);
    const origem = t.credit_card?.name ?? t.account?.name;
    return [
      diaMes(t.date),
      t.title.trim() || "(sem título)",
      t.is_expense ? `−${valor}` : `+${valor}`,
      origem,
    ]
      .filter(Boolean)
      .join(" · ");
  });
  const resto = ordenadas.length - MAX_LINHAS;
  if (resto > 0) linhas.push(`+${resto} ${resto === 1 ? "outra" : "outras"}`);

  // Faturas abertas atualizadas por causa das compras, com o valor novo.
  const abertas = faturas
    .filter((f) => f.fatura?.status === "OPEN")
    .map(
      (f) =>
        `${f.cartao} · vence ${diaMes(f.fatura!.vencimento)} · ${formatarBRL(f.fatura!.valor)}`,
    );
  if (abertas.length) linhas.push("", "*Fatura aberta*", ...abertas);

  return [titulo, "", ...linhas].join("\n");
}

/**
 * Manda o aviso, se o usuário configurou o WhatsApp e quer esse aviso. Devolve
 * se mandou; erros são lançados para quem chamou registrar.
 */
export async function notificarNovasTransacoes(
  userId: string,
  novas: DespezzasTransacao[],
  faturas: FaturaAtualizada[] = [],
) {
  if (!novas.length) return false;
  const config = await configuracaoWhatsapp(userId);
  if (!config?.novasTransacoes) return false;
  await enviarTexto(
    config.token,
    config.telefone,
    mensagemNovasTransacoes(novas, faturas),
  );
  return true;
}
