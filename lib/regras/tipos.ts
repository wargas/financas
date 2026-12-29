import type { TipoCategoria } from "@/lib/db/schema";

/** Regra como a tela usa. */
export type RegraCategoria = {
  id: number;
  termo: string;
  categoriaId: number;
  categoriaNome: string;
  tipo: TipoCategoria;
  /** Lançamentos que a regra pega e estão em outra categoria. */
  aTrocar: number;
};

export const TERMO_MIN = 2;
export const TERMO_MAX = 100;
