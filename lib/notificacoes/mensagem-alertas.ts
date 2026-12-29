// Textos dos alertas de fatura vencendo e de saldo baixo (sem banco, para testar).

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
