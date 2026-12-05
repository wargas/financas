const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompacto = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatarBRL = (v: number) => brl.format(v);
export const formatarBRLCompacto = (v: number) => brlCompacto.format(v);
