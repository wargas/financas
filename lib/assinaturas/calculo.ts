/** Vencimento num mês (1..12): o dia, ou o último dia se o mês for mais curto. */
export function vencimentoNoMes(dia: number, ano: number, mes: number): string {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ano}-${p(mes)}-${p(Math.min(dia, ultimo))}`;
}

/**
 * Próximo vencimento a partir de hoje (inclusive), no formato "YYYY-MM-DD".
 * Em meses mais curtos que o dia (ex.: dia 31 em abril), vence no último dia.
 */
export function proximoVencimento(dia: number, hoje: string): string {
  const [a, m, d] = hoje.split("-").map(Number);
  const noMes = (ano: number, mes: number) => {
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    return Math.min(dia, ultimo);
  };
  let ano = a;
  let mes = m;
  if (noMes(ano, mes) < d) {
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ano}-${p(mes)}-${p(noMes(ano, mes))}`;
}

/** Dias entre duas datas ISO (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
