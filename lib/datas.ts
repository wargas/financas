// Datas no formato ISO "YYYY-MM-DD" (sem fuso) e meses no formato "YYYY-MM".

const FUSO = "America/Sao_Paulo";

export function hojeISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date());
}

export type AnoMes = { ano: number; mes: number }; // mes 1..12

export function chaveMes({ ano, mes }: AnoMes) {
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

/** Lê "YYYY-MM"; se inválido, usa o mês atual. */
export function lerMes(valor: unknown): AnoMes {
  const m = typeof valor === "string" ? /^(\d{4})-(\d{2})$/.exec(valor) : null;
  if (m) {
    const ano = Number(m[1]);
    const mes = Number(m[2]);
    if (ano >= 2000 && ano <= 2100 && mes >= 1 && mes <= 12) return { ano, mes };
  }
  const [ano, mes] = hojeISO().split("-").map(Number);
  return { ano, mes };
}

export function deslocarMes({ ano, mes }: AnoMes, n: number): AnoMes {
  const total = ano * 12 + (mes - 1) + n;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

/** Intervalo [inicio, fim) de um mês, em ISO. */
export function intervaloDoMes(am: AnoMes) {
  return { inicio: `${chaveMes(am)}-01`, fim: `${chaveMes(deslocarMes(am, 1))}-01` };
}

/** Soma n meses a uma data ISO, ajustando para o último dia quando o mês é mais curto. */
export function somarMesesISO(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = deslocarMes({ ano: a, mes: m }, n);
  const ultimoDia = new Date(Date.UTC(alvo.ano, alvo.mes, 0)).getUTCDate();
  return `${chaveMes(alvo)}-${String(Math.min(d, ultimoDia)).padStart(2, "0")}`;
}

export function nomeMes({ ano, mes }: AnoMes) {
  const nome = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(ano, mes - 1, 1)),
  );
  return `${nome[0].toUpperCase()}${nome.slice(1)} de ${ano}`;
}

export function formatarData(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/** Lê "YYYY-MM-DD"; se inválido, usa hoje. */
/** `valor` se for uma data YYYY-MM-DD válida; senão null. */
export function diaValido(valor: unknown): string | null {
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [a, m, d] = valor.split("-").map(Number);
    const dt = new Date(Date.UTC(a, m - 1, d));
    if (dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) return valor;
  }
  return null;
}

export function lerDia(valor: unknown) {
  return diaValido(valor) ?? hojeISO();
}

export function somarDiasISO(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

export function nomeDia(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(a, m - 1, d)));
}

// Competência: mês ("YYYY-MM") a que um lançamento pertence no planejamento.

const anoMesDe = (isoOuMes: string): AnoMes => ({
  ano: Number(isoOuMes.slice(0, 4)),
  mes: Number(isoOuMes.slice(5, 7)),
});

/** Competência da data `iso` deslocada `n` meses ("YYYY-MM"). */
export function competenciaDe(iso: string, n = 0) {
  return chaveMes(deslocarMes(anoMesDe(iso), n));
}

/** Quantos meses a competência ("YYYY-MM" ou "YYYY-MM-DD") está à frente do mês da data. */
export function deslocamentoCompetencia(iso: string, competencia: string) {
  const a = anoMesDe(iso);
  const b = anoMesDe(competencia);
  return b.ano * 12 + b.mes - (a.ano * 12 + a.mes);
}

/** "2027-02" → "fev/2027". */
export function formatarCompetencia(competencia: string) {
  const { ano, mes } = anoMesDe(competencia);
  const nome = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(ano, mes - 1, 1)))
    .replace(".", "");
  return `${nome}/${ano}`;
}
