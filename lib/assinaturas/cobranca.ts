// Acha a cobrança de uma assinatura nas transações do Despezzas (sem banco, para
// testar). O nome na fatura raramente bate com o nome que o usuário deu, então a
// cobrança é reconhecida por:
// - o "nome na fatura" informado na assinatura (o título contém o texto); ou
// - o título aprendido no histórico: o mais frequente entre as cobranças do mesmo
//   cartão, perto do dia do vencimento e com exatamente o valor cadastrado; ou
// - uma palavra (4+ letras) em comum entre o título e o nome da assinatura.

import { normalizarTexto } from "@/lib/regras/aplicar";
import { diasEntre, vencimentoNoMes } from "./calculo";

/** Dias antes e depois do vencimento em que a cobrança é procurada. */
export const JANELA_DIAS = 5;
/** Diferença mínima (fração do valor) para contar como valor diferente. */
export const DIFERENCA_MINIMA = 0.01;

export type AssinaturaCobrada = {
  descricao: string;
  valorCentavos: number;
  diaVencimento: number;
  cartaoId: string | null;
  nomeNaFatura: string | null;
};

export type Cobranca = {
  data: string; // YYYY-MM-DD
  titulo: string;
  valorCentavos: number;
  cartaoId: string | null;
};

const palavras = (s: string) =>
  normalizarTexto(s)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length >= 4);

/** Distância em dias entre o dia do mês de uma data e o dia do vencimento. */
const distanciaDoDia = (data: string, dia: number) => {
  const d = Math.abs(Number(data.slice(8)) - dia);
  return Math.min(d, 31 - d);
};

/** Título mais frequente nas cobranças com o valor exato perto do vencimento. */
export function tituloAprendido(
  a: AssinaturaCobrada,
  cobrancas: Cobranca[],
): string | null {
  const contagem = new Map<string, number>();
  for (const c of cobrancas)
    if (
      c.valorCentavos === a.valorCentavos &&
      (!a.cartaoId || c.cartaoId === a.cartaoId) &&
      distanciaDoDia(c.data, a.diaVencimento) <= 3
    ) {
      const t = normalizarTexto(c.titulo);
      contagem.set(t, (contagem.get(t) ?? 0) + 1);
    }
  let melhor: string | null = null;
  let vezes = 0;
  for (const [t, n] of contagem) if (n > vezes) [melhor, vezes] = [t, n];
  return melhor;
}

/** O último vencimento cuja janela de cobrança já começou. */
export function vencimentoAtual(dia: number, hoje: string) {
  const [ano, mes] = hoje.split("-").map(Number);
  const deste = vencimentoNoMes(dia, ano, mes);
  if (diasEntre(hoje, deste) <= JANELA_DIAS) return deste;
  return mes === 1
    ? vencimentoNoMes(dia, ano - 1, 12)
    : vencimentoNoMes(dia, ano, mes - 1);
}

/**
 * A cobrança do vencimento atual: com o valor cadastrado, se houver; senão a mais
 * perto do vencimento, entre metade e o dobro do valor (fora disso é outra compra
 * no mesmo lugar). null se ainda não veio ou não foi reconhecida.
 */
export function cobrancaDoVencimento(
  a: AssinaturaCobrada,
  cobrancas: Cobranca[],
  hoje: string,
  vencimento = vencimentoAtual(a.diaVencimento, hoje),
): (Cobranca & { vencimento: string }) | null {
  const doCartao = cobrancas.filter(
    (c) => !a.cartaoId || c.cartaoId === a.cartaoId,
  );
  const nome = a.nomeNaFatura ? normalizarTexto(a.nomeNaFatura) : null;
  const aprendido = nome ? null : tituloAprendido(a, doCartao);
  const daAssinatura = new Set(palavras(a.descricao));
  const reconhece = (c: Cobranca) => {
    const t = normalizarTexto(c.titulo);
    if (nome) return t.includes(nome);
    return (
      t === aprendido || palavras(c.titulo).some((p) => daAssinatura.has(p))
    );
  };
  const candidatas = doCartao.filter(
    (c) =>
      Math.abs(diasEntre(vencimento, c.data)) <= JANELA_DIAS &&
      c.valorCentavos >= a.valorCentavos / 2 &&
      c.valorCentavos <= a.valorCentavos * 2 &&
      reconhece(c),
  );
  if (!candidatas.length) return null;
  const escolhida =
    candidatas.find((c) => c.valorCentavos === a.valorCentavos) ??
    [...candidatas].sort(
      (x, y) =>
        Math.abs(diasEntre(vencimento, x.data)) -
          Math.abs(diasEntre(vencimento, y.data)) ||
        Math.abs(x.valorCentavos - a.valorCentavos) -
          Math.abs(y.valorCentavos - a.valorCentavos),
    )[0];
  return { ...escolhida, vencimento };
}

/** Se a cobrança difere do valor cadastrado o bastante para avisar. */
export const valorMudou = (cadastrado: number, cobrado: number) =>
  Math.abs(cobrado - cadastrado) >= Math.max(1, cadastrado * DIFERENCA_MINIMA);

/**
 * A última cobrança reconhecida: a do vencimento atual ou, se ainda não veio, a de
 * um dos vencimentos anteriores (até `meses` para trás).
 */
export function ultimaCobranca(
  a: AssinaturaCobrada,
  cobrancas: Cobranca[],
  hoje: string,
  meses = 3,
) {
  let vencimento = vencimentoAtual(a.diaVencimento, hoje);
  for (let i = 0; i <= meses; i++) {
    const c = cobrancaDoVencimento(a, cobrancas, hoje, vencimento);
    if (c) return c;
    const [ano, mes] = vencimento.split("-").map(Number);
    vencimento =
      mes === 1
        ? vencimentoNoMes(a.diaVencimento, ano - 1, 12)
        : vencimentoNoMes(a.diaVencimento, ano, mes - 1);
  }
  return null;
}

/** Vencimento da assinatura mais perto da data (no mês dela, no anterior ou no seguinte). */
export function vencimentoMaisPerto(dia: number, data: string) {
  const [ano, mes] = data.split("-").map(Number);
  return [-1, 0, 1]
    .map((n) => {
      const m = mes + n;
      return m < 1
        ? vencimentoNoMes(dia, ano - 1, 12)
        : m > 12
          ? vencimentoNoMes(dia, ano + 1, 1)
          : vencimentoNoMes(dia, ano, m);
    })
    .reduce((a, b) =>
      Math.abs(diasEntre(data, b)) < Math.abs(diasEntre(data, a)) ? b : a,
    );
}

const mesma = (a: Cobranca, b: Cobranca) =>
  a.data === b.data &&
  a.valorCentavos === b.valorCentavos &&
  a.cartaoId === b.cartaoId &&
  normalizarTexto(a.titulo) === normalizarTexto(b.titulo);

/**
 * De qual assinatura é a cobrança: a que, no vencimento mais perto da data, a
 * reconhece como a sua (a mesma escolha da última cobrança e do alerta). Se
 * mais de uma reconhecer, fica a de valor mais perto. `historico` deve incluir
 * a própria cobrança.
 */
export function assinaturaDaCobranca<A extends AssinaturaCobrada>(
  assinaturas: A[],
  cobranca: Cobranca,
  historico: Cobranca[],
): { assinatura: A; vencimento: string } | null {
  let melhor: { assinatura: A; vencimento: string } | null = null;
  for (const a of assinaturas) {
    const vencimento = vencimentoMaisPerto(a.diaVencimento, cobranca.data);
    if (Math.abs(diasEntre(vencimento, cobranca.data)) > JANELA_DIAS) continue;
    const c = cobrancaDoVencimento(a, historico, cobranca.data, vencimento);
    if (!c || !mesma(c, cobranca)) continue;
    if (
      !melhor ||
      Math.abs(a.valorCentavos - cobranca.valorCentavos) <
        Math.abs(melhor.assinatura.valorCentavos - cobranca.valorCentavos)
    )
      melhor = { assinatura: a, vencimento };
  }
  return melhor;
}
