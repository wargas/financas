// Textos dos alertas de fatura vencendo, saldo baixo e assinatura com outro valor
// (sem banco, para testar).

import { diasEntre } from "@/lib/assinaturas/calculo";
import { formatarCompetencia, formatarData } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";

export type FaturaVencendo = {
  cartao: string;
  mes: string; // YYYY-MM do vencimento
  vencimento: string; // YYYY-MM-DD
  /** Quanto falta pagar, em reais. */
  saldo: number;
  link: string | null;
};

const quando = (hoje: string, dia: string) => {
  const d = diasEntre(hoje, dia);
  if (d === 0) return "vence hoje";
  if (d === 1) return "vence amanhã";
  if (d > 1) return `vence em ${d} dias (${formatarData(dia)})`;
  return `venceu em ${formatarData(dia)}`;
};

export function mensagemFaturasVencendo(
  hoje: string,
  faturas: FaturaVencendo[],
) {
  const titulo =
    faturas.length === 1
      ? "*Fatura para pagar*"
      : `*${faturas.length} faturas para pagar*`;
  const linhas = [...faturas]
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .map((f) =>
      [
        `• *${f.cartao}* (${formatarCompetencia(f.mes)}): ${formatarBRL(f.saldo)}, ${quando(hoje, f.vencimento)}`,
        f.link,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  return [titulo, ...linhas].join("\n");
}

export type SaldoBaixo = {
  data: string; // dia do menor saldo
  saldo: number;
  limite: number;
  link: string | null;
};

export function mensagemSaldoBaixo(s: SaldoBaixo) {
  const titulo =
    s.saldo < 0 ? "*Saldo projetado negativo*" : "*Saldo projetado baixo*";
  return [
    titulo,
    `O caixa deve chegar a ${formatarBRL(s.saldo)} em ${formatarData(s.data)}${s.saldo >= 0 ? `, abaixo de ${formatarBRL(s.limite)}` : ""}.`,
    s.link,
  ]
    .filter(Boolean)
    .join("\n");
}

export type AssinaturaOutroValor = {
  descricao: string;
  /** Em reais. */
  cadastrado: number;
  cobrado: number;
  data: string; // dia da cobrança
  cartao: string | null;
};

export function mensagemAssinaturasOutroValor(
  assinaturas: AssinaturaOutroValor[],
  link: string | null,
) {
  const titulo =
    assinaturas.length === 1
      ? "*Assinatura com outro valor*"
      : `*${assinaturas.length} assinaturas com outro valor*`;
  const linhas = assinaturas.map((a) => {
    const dif = a.cobrado - a.cadastrado;
    const pct = Math.round((dif / a.cadastrado) * 100);
    return `• *${a.descricao}*: cobrada ${formatarBRL(a.cobrado)} em ${formatarData(a.data)}${a.cartao ? ` no ${a.cartao}` : ""}; cadastrada ${formatarBRL(a.cadastrado)} (${dif > 0 ? "+" : "−"}${formatarBRL(Math.abs(dif))}, ${pct > 0 ? "+" : "−"}${Math.abs(pct)}%)`;
  });
  return [
    titulo,
    ...linhas,
    "Se o preço mudou, atualize o valor em Assinaturas para a projeção ficar certa.",
    link,
  ]
    .filter(Boolean)
    .join("\n");
}
