// Escolha da regra para uma descrição (sem banco, para testar e para o cliente).

export const normalizarTexto = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

type Regra = { termo: string; categoriaId: number; tipo: string };

/**
 * A regra que vale para a descrição: a de termo mais longo (a mais específica)
 * entre as do mesmo tipo cujo termo aparece na descrição. Sem nenhuma, null.
 */
export function regraPara<R extends Regra>(
  descricao: string,
  tipo: string,
  regras: R[],
): R | null {
  const d = normalizarTexto(descricao);
  let melhor: R | null = null;
  let tamanho = 0;
  for (const r of regras) {
    if (r.tipo !== tipo) continue;
    const t = normalizarTexto(r.termo);
    if (t && t.length > tamanho && d.includes(t)) {
      melhor = r;
      tamanho = t.length;
    }
  }
  return melhor;
}
