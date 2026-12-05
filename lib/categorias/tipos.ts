import type { TipoCategoria } from "@/lib/db/schema";

export type OpcaoCategoria = { id: number; nome: string; tipo: TipoCategoria };
export type CategoriaResumo = OpcaoCategoria & { lancamentos: number; metaAnual: number };

export const CATEGORIAS_PADRAO: { nome: string; tipo: TipoCategoria }[] = [
  { nome: "Salário", tipo: "receita" },
  { nome: "Renda extra", tipo: "receita" },
  { nome: "Rendimentos", tipo: "receita" },
  { nome: "Outras receitas", tipo: "receita" },
  { nome: "Moradia", tipo: "despesa" },
  { nome: "Contas da casa", tipo: "despesa" },
  { nome: "Mercado", tipo: "despesa" },
  { nome: "Alimentação fora", tipo: "despesa" },
  { nome: "Transporte", tipo: "despesa" },
  { nome: "Saúde", tipo: "despesa" },
  { nome: "Educação", tipo: "despesa" },
  { nome: "Lazer", tipo: "despesa" },
  { nome: "Assinaturas", tipo: "despesa" },
  { nome: "Vestuário", tipo: "despesa" },
  { nome: "Cuidados pessoais", tipo: "despesa" },
  { nome: "Impostos e taxas", tipo: "despesa" },
  { nome: "Outras despesas", tipo: "despesa" },
];
