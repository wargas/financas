/**
 * Cores de identidade do app: receitas em azul, despesas em laranja.
 * Vermelho e verde ficam só para status (estourou, atrasado, pago).
 */
export const COR_FUNDO_TIPO = {
  receita: "bg-[#257de0] dark:bg-[#338ced]",
  despesa: "bg-[#f47230] dark:bg-[#e76624]",
} as const;

/** Texto de valores de receita: o azul, escurecido para ter contraste em letra pequena. */
export const COR_TEXTO_RECEITA = "text-[#1c64b8] dark:text-[#6aaaf2]";

/** Texto de valores de despesa/saída: o laranja, escurecido para ter contraste. */
export const COR_TEXTO_DESPESA = "text-[#b9501b] dark:text-[#f08a55]";
