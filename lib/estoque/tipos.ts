// Tipos e utilitários do estoque, usados no servidor e no cliente.

/** Sigla guardada no produto → nome mostrado na escolha. */
export const UNIDADES = {
  un: "Unidade (un)",
  kg: "Quilo (kg)",
  g: "Grama (g)",
  L: "Litro (L)",
  ml: "Mililitro (ml)",
  pct: "Pacote (pct)",
  cx: "Caixa (cx)",
  lata: "Lata",
  dz: "Dúzia (dz)",
} as const;

export type Unidade = keyof typeof UNIDADES;

export type TipoMovimentoEstoque = "compra" | "apuracao";

/** Abas da página de estoque (a escolhida fica em `?aba=`). */
/** Abaixo disso (em dias de consumo) o produto aparece como "acabando". */
export const DIAS_ALERTA = 7;

export const ABAS = ["produtos", "planejadas", "historico"] as const;
export type Aba = (typeof ABAS)[number];

export type ProdutoEstoque = {
  id: number;
  nome: string;
  unidade: string;
  saldo: number;
  ultimaApuracao: string | null; // YYYY-MM-DD
  ultimaCompra: string | null; // YYYY-MM-DD
  /** Consumo médio por dia entre as apurações recentes; null sem dados suficientes. */
  consumoDia: number | null;
  /** Quantos dias o saldo dura no ritmo de consumo; null sem consumo conhecido. */
  diasRestantes: number | null;
};

export type MovimentoEstoque = {
  id: number;
  data: string;
  produtoId: number;
  produto: string;
  unidade: string;
  tipo: TipoMovimentoEstoque;
  quantidade: number;
  /** Só na apuração: saldo anterior menos o contado (negativo = sobrou mais do que o registrado). */
  consumo: number | null;
};

export const PRODUTOS_SUGERIDOS: { nome: string; unidade: Unidade }[] = [
  { nome: "Arroz", unidade: "kg" },
  { nome: "Feijão", unidade: "kg" },
  { nome: "Café", unidade: "pct" },
  { nome: "Açúcar", unidade: "kg" },
  { nome: "Óleo", unidade: "un" },
  { nome: "Leite", unidade: "L" },
  { nome: "Macarrão", unidade: "pct" },
  { nome: "Sal", unidade: "kg" },
];

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** Ex.: "1,5 kg", "2 pct" (usa a sigla, que não tem plural). */
export function formatarQuantidade(quantidade: number, unidade?: string) {
  const n = numero.format(quantidade);
  return unidade ? `${n} ${unidade}` : n;
}

/** Lê "1,5" ou "1.5"; null se vazio ou inválido. */
export function lerQuantidade(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  // "1.234,5" → 1234.5; "1,5" → 1.5; "1.5" → 1.5
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  return Number(normal);
}

export type PlanoEstoque = {
  id: number;
  nome: string;
  criadoEm: string; // YYYY-MM-DD
  /** Data em que virou compra; null enquanto só planejado. */
  compradoEm: string | null;
  /** `pego`: já está no carrinho (marcado no mercado). */
  itens: { produtoId: number; quantidade: number; pego: boolean }[];
};
