import type { VisaoMes } from "./tipos";

/** URL da tela de lançamentos para um ou mais meses ("YYYY-MM"). */
export function urlLancamentos(chaves: string[], visao: VisaoMes) {
  const params = new URLSearchParams();
  if (chaves.length === 1) params.set("mes", chaves[0]);
  else params.set("meses", chaves.join(","));
  if (visao === "data") params.set("visao", "data");
  return `/lancamentos?${params.toString().replaceAll("%2C", ",")}`;
}
