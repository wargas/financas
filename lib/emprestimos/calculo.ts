import { somarMesesISO } from "@/lib/datas";

/**
 * Contas de empréstimo pela Tabela Price (parcelas iguais). Taxas em fração
 * (1,99% a.m. = 0.0199); valores em reais.
 *
 * `dias1` é o prazo entre a contratação e a 1ª parcela. Os juros desse primeiro
 * período são pro rata dia (mês de 30 dias); os seguintes, um mês de taxa cada.
 * Sem a data da contratação, vale um mês (30 dias), a Price comum.
 *
 * Parcela balão: parte do valor contratado (o valor inicial do balão) que não
 * entra nas parcelas e é cobrada junto com a última, corrigida pela mesma taxa
 * desde a contratação. As parcelas Price amortizam só o restante.
 */

/** Juros compostos de `dias` dias à taxa mensal `i` (fração). */
const jurosDias = (i: number, dias: number) => (1 + i) ** (dias / 30) - 1;

/** Parcela de um empréstimo de `valor` em `n` meses à taxa `i`. */
export function parcelaPrice(valor: number, i: number, n: number, dias1 = 30) {
  if (n <= 0) return 0;
  if (i <= 0) return valor / n;
  // O valor corrigido até um mês antes da 1ª parcela vira uma Price comum.
  const corrigido = valor * (1 + jurosDias(i, dias1 - 30));
  return (corrigido * i) / (1 - (1 + i) ** -n);
}

/**
 * Taxa mensal que faz `n` parcelas de `parcela` pagarem `valor` (busca binária).
 * null quando não há taxa possível (parcelas somam menos que o valor).
 */
export function taxaImplicita(
  valor: number,
  parcela: number,
  n: number,
  dias1 = 30,
) {
  if (valor <= 0 || parcela <= 0 || n <= 0 || parcela * n < valor) return null;
  let baixo = 0;
  let alto = 1; // 100% a.m.
  if (parcelaPrice(valor, alto, n, dias1) < parcela) return null;
  for (let k = 0; k < 100; k++) {
    const meio = (baixo + alto) / 2;
    if (parcelaPrice(valor, meio, n, dias1) < parcela) baixo = meio;
    else alto = meio;
  }
  return (baixo + alto) / 2;
}

/** Meses (fração) da contratação até a última parcela. */
const mesesAteUltima = (prazo: number, dias1: number) => dias1 / 30 + prazo - 1;

/** Valor do balão no vencimento: o valor inicial corrigido até a última parcela. */
export function valorBalao(
  balao: number,
  i: number,
  prazo: number,
  dias1 = 30,
) {
  if (balao <= 0) return 0;
  return balao * (1 + i) ** mesesAteUltima(prazo, dias1);
}

export type DadosEmprestimo = {
  valor: number;
  /** Fração ao mês. */
  taxa: number;
  parcela: number;
  prazo: number;
  /** Vencimento da 1ª parcela ("YYYY-MM-DD") ou null. */
  primeiraParcela: string | null;
  /** Data da contratação ("YYYY-MM-DD") ou null. */
  contratacao: string | null;
  /** Valor inicial da parcela balão (0 = sem balão). */
  balao?: number;
  /** Parcelas marcadas à mão: nº → paga. As outras seguem a data (vencida = paga). */
  marcacoes?: Record<number, boolean>;
};

/** Dias entre a contratação e a 1ª parcela; 30 (um mês) se faltar alguma data. */
export function diasPrimeiroPeriodo(
  contratacao: string | null | undefined,
  primeira: string | null | undefined,
) {
  if (!contratacao || !primeira) return 30;
  return Math.max(diasEntre(contratacao, primeira), 0);
}

/** Vencimento da parcela `k` (0 = a primeira): mesmo dia nos meses seguintes. */
export const vencimento = (primeira: string, k: number) =>
  somarMesesISO(primeira, k);
const vencimento_ = vencimento;

/**
 * Resumo do empréstimo no dia `hoje` ("YYYY-MM-DD"). Uma parcela está paga se foi
 * marcada assim ou, sem marcação, se o vencimento já chegou.
 */
export function resumoEmprestimo(e: DadosEmprestimo, hoje: string) {
  const balaoFinal = valorBalao(
    e.balao ?? 0,
    e.taxa,
    e.prazo,
    diasPrimeiroPeriodo(e.contratacao, e.primeiraParcela),
  );
  const total = e.parcela * e.prazo + balaoFinal;
  const base = { total, juros: total - e.valor, balaoFinal };
  if (!e.primeiraParcela) {
    return {
      ...base,
      pagas: null,
      restantes: null,
      faltam: null,
      saldo: null,
      proxima: null,
      proximaNumero: null,
      proximaBalao: false,
      ultima: null,
      quitado: false,
    };
  }
  const linhas = tabelaParcelas(e, hoje);
  const abertas = linhas.filter((l) => !l.paga);
  // Contagem das parcelas mensais; o balão entra no saldo e na quitação.
  const restantes = abertas.filter((l) => !l.balao).length;
  return {
    ...base,
    pagas: e.prazo - restantes,
    restantes,
    // O que falta pagar nos vencimentos (parcelas e balão em aberto).
    faltam: abertas.reduce((t, l) => t + l.parcela, 0),
    // Para quitar hoje: o valor atual de cada parcela em aberto.
    saldo: abertas.reduce((t, l) => t + (l.valorAtual ?? 0), 0),
    proxima: abertas[0]?.vencimento ?? null,
    proximaNumero: abertas[0]?.numero ?? null,
    proximaBalao: abertas[0]?.balao ?? false,
    ultima: vencimento(e.primeiraParcela, e.prazo - 1),
    quitado: abertas.length === 0,
  };
}

/** Dias de `de` até `ate` ("YYYY-MM-DD"). */
function diasEntre(de: string, ate: string) {
  return Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  );
}

export type LinhaParcela = {
  /** 1..prazo; o balão é prazo + 1. */
  numero: number;
  /** A parcela balão (vence junto com a última). */
  balao: boolean;
  /** Vencimento ("YYYY-MM-DD"); null sem a data da 1ª parcela. */
  vencimento: string | null;
  parcela: number;
  juros: number;
  amortizacao: number;
  /** Saldo devedor depois de pagar esta parcela (com o balão corrigido até a data). */
  saldo: number;
  /** Marcada à mão ou, sem marcação, vencida. null sem a data da 1ª parcela. */
  paga: boolean | null;
  /**
   * Quanto a parcela vale hoje (para antecipar): descontada pela taxa do contrato
   * pelos dias até o vencimento (mês de 30 dias). null se paga ou sem data.
   */
  valorAtual: number | null;
};

/** Tabela Price do empréstimo: juros, amortização e saldo a cada parcela. */
export function tabelaParcelas(
  e: DadosEmprestimo,
  hoje: string,
): LinhaParcela[] {
  const linhas: LinhaParcela[] = [];
  const balao = e.balao ?? 0;
  // As parcelas amortizam o valor menos o balão; o balão rende à parte.
  let saldo = e.valor - balao;
  const dias1 = diasPrimeiroPeriodo(e.contratacao, e.primeiraParcela);
  const balaoEm = (k: number) =>
    balao > 0 ? balao * (1 + e.taxa) ** (dias1 / 30 + k) : 0;
  const estaPaga = (numero: number, vencimento: string | null) =>
    vencimento ? (e.marcacoes?.[numero] ?? vencimento <= hoje) : null;
  for (let k = 0; k < e.prazo; k++) {
    // 1ª parcela: juros dos dias desde a contratação; as demais, um mês.
    let juros = saldo * (k === 0 ? jurosDias(e.taxa, dias1) : e.taxa);
    let amortizacao = e.parcela - juros;
    // Última parcela: a parcela informada é arredondada em centavos; os centavos
    // de diferença ficam nos juros para a amortização fechar o valor contratado.
    if (k === e.prazo - 1 && Math.abs(saldo - amortizacao) < 1) {
      amortizacao = saldo;
      juros = e.parcela - amortizacao;
    }
    saldo -= amortizacao;
    const vencimento = e.primeiraParcela
      ? vencimento_(e.primeiraParcela, k)
      : null;
    linhas.push({
      numero: k + 1,
      balao: false,
      vencimento,
      parcela: e.parcela,
      juros,
      amortizacao,
      saldo: saldo + balaoEm(k),
      paga: estaPaga(k + 1, vencimento),
      valorAtual: null,
    });
  }
  if (balao > 0) {
    const final = balaoEm(e.prazo - 1);
    const vencimento = linhas.at(-1)?.vencimento ?? null;
    linhas.push({
      numero: e.prazo + 1,
      balao: true,
      vencimento,
      parcela: final,
      juros: final - balao,
      amortizacao: balao,
      saldo: 0,
      paga: estaPaga(e.prazo + 1, vencimento),
      valorAtual: null,
    });
  }
  // Mês de cada linha (o balão vence no mês da última parcela).
  const mes = (l: LinhaParcela) => (l.balao ? e.prazo : l.numero);
  // Valor atual: desconta os dias até a próxima parcela e, dali, um mês por parcela
  // (a mesma conta da tabela, então na contratação as parcelas valem o contratado).
  const proxima = linhas.find((l) => l.paga === false);
  if (proxima?.vencimento) {
    const ate = diasEntre(hoje, proxima.vencimento) / 30;
    for (const l of linhas)
      if (l.paga === false)
        l.valorAtual =
          l.parcela / (1 + e.taxa) ** (ate + mes(l) - mes(proxima));
  }
  return linhas;
}

/**
 * Completa taxa ou parcela quando só uma foi informada (Tabela Price).
 * Taxa em percentual (1,99); devolve um erro quando não dá para calcular.
 */
export function completarEmprestimo({
  valor,
  taxaPercentual,
  parcela,
  prazo,
  dias1 = 30,
  balao = 0,
}: {
  valor: number;
  taxaPercentual: number | null;
  parcela: number | null;
  prazo: number;
  /** Dias entre a contratação e a 1ª parcela. */
  dias1?: number;
  /** Valor inicial do balão: sai do valor que as parcelas pagam. */
  balao?: number;
}):
  | { ok: true; taxaPercentual: number; parcela: number }
  | { ok: false; erro: string } {
  if (taxaPercentual !== null && parcela !== null)
    return { ok: true, taxaPercentual, parcela };
  if (balao >= valor)
    return {
      ok: false,
      erro: "O balão deve ser menor que o valor contratado.",
    };
  valor -= balao;
  if (parcela !== null) {
    const taxa = taxaImplicita(valor, parcela, prazo, dias1);
    if (taxa === null)
      return {
        ok: false,
        erro: "As parcelas não pagam o valor contratado: confira a parcela e o prazo.",
      };
    return { ok: true, parcela, taxaPercentual: Math.round(taxa * 1e6) / 1e4 };
  }
  if (taxaPercentual !== null)
    return {
      ok: true,
      taxaPercentual,
      parcela:
        Math.round(
          parcelaPrice(valor, taxaPercentual / 100, prazo, dias1) * 100,
        ) / 100,
    };
  return { ok: false, erro: "Informe a taxa mensal ou o valor da parcela." };
}

/** "1,99" ou "1.99" → 1.99; vazio ou inválido → null. */
export function lerPercentual(texto: string) {
  const t = texto.trim().replace("%", "").replace(",", ".");
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

const pct = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/** 0.0199 → "1,99%". */
export const formatarTaxa = (fracao: number) => `${pct.format(fracao * 100)}%`;

/** "YYYY-MM" do mês em que o empréstimo começa a dever: a contratação ou, sem ela, um mês antes da 1ª parcela. */
export function mesInicial(e: DadosEmprestimo) {
  if (!e.primeiraParcela) return null;
  return (e.contratacao ?? vencimento(e.primeiraParcela, -1)).slice(0, 7);
}

/**
 * Saldo devedor no fim de cada mês do `ano` (jan…dez), pela tabela do contrato:
 * o saldo depois das parcelas que vencem até o fim do mês (antes da 1ª, o valor
 * contratado). null antes do empréstimo começar, depois do mês da quitação e
 * sem a data da 1ª parcela.
 */
export function saldoPorMes(
  e: DadosEmprestimo,
  ano: number,
): (number | null)[] {
  const inicio = mesInicial(e);
  if (!inicio) return Array(12).fill(null);
  // As marcações não mudam o saldo da tabela; só o vencimento importa aqui.
  const linhas = tabelaParcelas({ ...e, marcacoes: {} }, `${ano}-12-31`);
  const fim = linhas.at(-1)!.vencimento!.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => {
    const mes = `${ano}-${String(i + 1).padStart(2, "0")}`;
    if (mes < inicio || mes > fim) return null;
    // "YYYY-MM-31" fica depois de qualquer dia do mês na comparação de texto.
    const vencidas = linhas.filter((l) => l.vencimento! <= `${mes}-31`);
    return vencidas.at(-1)?.saldo ?? e.valor;
  });
}

/** Anos em que o empréstimo tem saldo devedor (do início ao mês da última parcela). */
export function anosDoEmprestimo(e: DadosEmprestimo) {
  const inicio = mesInicial(e);
  if (!inicio) return null;
  const ultima = vencimento(e.primeiraParcela!, e.prazo - 1);
  return { de: Number(inicio.slice(0, 4)), ate: Number(ultima.slice(0, 4)) };
}
