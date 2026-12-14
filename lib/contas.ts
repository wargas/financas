import type { ContaDespezzas } from "@/lib/despezzas";

const relativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

/** "há 5 minutos", "há 2 horas", "ontem"… a partir de um instante ISO. */
export function haQuanto(iso: string, agora: number) {
  const min = Math.round((agora - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return relativo.format(-min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return relativo.format(-h, "hour");
  return relativo.format(-Math.round(h / 24), "day");
}

/** Saldo total (só das contas marcadas para entrar nele) e situação das sincronizações. */
export function resumoContas(contas: ContaDespezzas[]) {
  const noTotal = contas.filter((c) => c.noSaldoTotal);
  return {
    total: noTotal.reduce((s, c) => s + c.saldo, 0),
    contasNoTotal: noTotal.length,
    /** Sincronização mais antiga entre as contas conectadas a banco. */
    maisAntiga: contas.flatMap((c) => (c.conectada && c.atualizadaEm ? [c.atualizadaEm] : [])).sort()[0] ?? null,
    comAtencao: contas.filter((c) => c.precisaAtencao).length,
  };
}
