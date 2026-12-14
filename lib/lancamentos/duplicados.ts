import "server-only";

import { and, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { categoria, duplicadoIgnorado, lancamento } from "@/lib/db/schema";
import { intervalosDosMeses, somarDiasISO, type AnoMes } from "@/lib/datas";
import { ErroDeUsuario } from "@/lib/resultado";
import { colunasLancamento, comTags, paraLinha } from "./queries";
import type { LancamentoLinha } from "./tipos";

/** Distância máxima, em dias, entre as datas de dois lançamentos duplicados. */
const JANELA_DIAS = 3;

export type GrupoDuplicados = {
  lancamentos: LancamentoLinha[];
  /** As descrições se parecem (sinal mais forte que só valor e data). */
  descricaoParecida: boolean;
};

const PALAVRAS_IGNORADAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "no", "na", "pag", "pgto", "compra"]);

function palavras(descricao: string) {
  return new Set(
    descricao
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 1 && !/^\d+$/.test(p) && !PALAVRAS_IGNORADAS.has(p)),
  );
}

function parecidas(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return false;
  let comuns = 0;
  for (const p of a) if (b.has(p)) comuns++;
  // Uma descrição contida na outra ("Mercado" × "Mercado Extra") ou metade das palavras em comum.
  return comuns === Math.min(a.size, b.size) || comuns / new Set([...a, ...b]).size >= 0.5;
}

function dias(a: string, b: string) {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

const chavePar = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * Agrupa lançamentos que parecem ser o mesmo: mesmo tipo e valor, datas a até
 * JANELA_DIAS dias. Ignora os "sem efeito", parcelas da mesma série e pares que
 * o usuário já disse não serem duplicados. Dois importados só contam se as
 * descrições se parecem (o Despezzas raramente traz o mesmo gasto duas vezes).
 */
export function agruparDuplicados(linhas: LancamentoLinha[], ignorados: Set<string>): GrupoDuplicados[] {
  const candidatos = linhas.filter((l) => !l.semEfeito);
  const pai = new Map(candidatos.map((l) => [l.id, l.id]));
  const raiz = (id: number): number => {
    const p = pai.get(id)!;
    if (p === id) return id;
    const r = raiz(p);
    pai.set(id, r);
    return r;
  };
  const comDescricaoParecida = new Set<number>();
  const pal = new Map(candidatos.map((l) => [l.id, palavras(l.descricao)]));

  // Ordenados por tipo, valor e data: só compara vizinhos dentro da janela.
  const ordenados = [...candidatos].sort(
    (a, b) => a.tipo.localeCompare(b.tipo) || a.valor - b.valor || a.data.localeCompare(b.data),
  );
  for (let i = 0; i < ordenados.length; i++) {
    const a = ordenados[i];
    for (let j = i + 1; j < ordenados.length; j++) {
      const b = ordenados[j];
      if (b.tipo !== a.tipo || b.valor !== a.valor || dias(a.data, b.data) > JANELA_DIAS) break;
      if (a.serieId && a.serieId === b.serieId) continue;
      if (ignorados.has(chavePar(a.id, b.id))) continue;
      const parecida = parecidas(pal.get(a.id)!, pal.get(b.id)!);
      if (a.importado && b.importado && !parecida) continue;
      pai.set(raiz(b.id), raiz(a.id));
      if (parecida) comDescricaoParecida.add(a.id).add(b.id);
    }
  }

  const grupos = new Map<number, LancamentoLinha[]>();
  for (const l of candidatos) {
    const r = raiz(l.id);
    grupos.set(r, [...(grupos.get(r) ?? []), l]);
  }
  return [...grupos.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({
      lancamentos: g.sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id),
      descricaoParecida: g.some((l) => comDescricaoParecida.has(l.id)),
    }))
    .sort(
      (a, b) =>
        Number(b.descricaoParecida) - Number(a.descricaoParecida) ||
        a.lancamentos[0].data.localeCompare(b.lancamentos[0].data),
    );
}

/** Possíveis duplicados com ao menos um lançamento nos meses (pela data ou competência). */
export async function listarPossiveisDuplicados(userId: string, meses: AnoMes[]) {
  const intervalos = intervalosDosMeses(meses);
  const periodos = intervalos.map(({ inicio, fim }) =>
    and(gte(lancamento.data, somarDiasISO(inicio, -JANELA_DIAS)), lt(lancamento.data, somarDiasISO(fim, JANELA_DIAS))),
  );
  const [rows, ignorados] = await Promise.all([
    db
      .select(colunasLancamento)
      .from(lancamento)
      .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
      .where(and(eq(lancamento.userId, userId), eq(lancamento.semEfeito, false), or(...periodos))),
    db
      .select({ a: duplicadoIgnorado.lancamentoA, b: duplicadoIgnorado.lancamentoB })
      .from(duplicadoIgnorado)
      .where(eq(duplicadoIgnorado.userId, userId)),
  ]);
  const noPeriodo = (l: LancamentoLinha) =>
    intervalos.some(
      ({ inicio, fim }) =>
        (l.data >= inicio && l.data < fim) || (`${l.competencia}-01` >= inicio && `${l.competencia}-01` < fim),
    );
  const grupos = agruparDuplicados(
    rows.map(paraLinha),
    new Set(ignorados.map((p) => chavePar(p.a, p.b))),
  ).filter((g) => g.lancamentos.some(noPeriodo));
  if (!grupos.length) return grupos;

  const comTagsPorId = new Map(
    (await comTags(grupos.flatMap((g) => g.lancamentos))).map((l) => [l.id, l]),
  );
  return grupos.map((g) => ({ ...g, lancamentos: g.lancamentos.map((l) => comTagsPorId.get(l.id)!) }));
}

/** Marca todos os pares de um grupo como "não são duplicados". */
export async function ignorarDuplicados(userId: string, ids: number[]) {
  const lista = [...new Set(z.array(z.number().int().positive()).max(50).parse(ids))].sort((a, b) => a - b);
  if (lista.length < 2) throw new ErroDeUsuario("Informe ao menos dois lançamentos");
  const existentes = await db
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.userId, userId), inArray(lancamento.id, lista)));
  if (existentes.length !== lista.length) throw new ErroDeUsuario("Lançamentos não encontrados");

  const pares = lista.flatMap((a, i) => lista.slice(i + 1).map((b) => ({ userId, lancamentoA: a, lancamentoB: b })));
  await db
    .insert(duplicadoIgnorado)
    .values(pares)
    .onDuplicateKeyUpdate({ set: { id: sql`${duplicadoIgnorado.id}` } });
}
