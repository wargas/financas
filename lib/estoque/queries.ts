import "server-only";

import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  estoqueMovimento,
  estoquePlano,
  estoquePlanoItem,
  estoqueProduto,
} from "@/lib/db/schema";
import { somarDiasISO } from "@/lib/datas";
import type {
  MovimentoEstoque,
  ProdutoEstoque,
  TipoMovimentoEstoque,
  PlanoEstoque,
} from "./tipos";

/** Janela das apurações usadas no consumo médio. */
const JANELA_CONSUMO_DIAS = 60;
/** Quantos movimentos mostrar no histórico. */
const HISTORICO = 100;

type Mov = {
  id: number;
  produtoId: number;
  data: string;
  tipo: TipoMovimentoEstoque;
  milesimos: number;
};

function diasEntre(de: string, ate: string) {
  return Math.round(
    (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * Percorre os movimentos de um produto em ordem: compra soma ao saldo; apuração
 * substitui o saldo pelo contado, e a diferença para o saldo anterior é o consumo.
 * Tudo em milésimos, para não acumular erro de arredondamento.
 */
export function calcularProduto(movs: Mov[], hoje: string) {
  let saldo = 0;
  const consumoPorMov = new Map<number, number>();
  const apuracoes: { data: string; consumo: number }[] = [];
  let ultimaApuracao: string | null = null;
  let ultimaCompra: string | null = null;
  for (const m of movs) {
    if (m.tipo === "compra") {
      saldo += m.milesimos;
      ultimaCompra = m.data;
    } else {
      const consumo = saldo - m.milesimos;
      consumoPorMov.set(m.id, consumo);
      apuracoes.push({ data: m.data, consumo });
      saldo = m.milesimos;
      ultimaApuracao = m.data;
    }
  }

  // Consumo médio: entre a primeira e a última apuração da janela, o consumido é a soma
  // dos consumos das apurações seguintes à primeira (as compras do meio já entram nelas).
  const inicioJanela = somarDiasISO(hoje, -JANELA_CONSUMO_DIAS);
  const recentes = apuracoes.filter((a) => a.data >= inicioJanela);
  let consumoDia: number | null = null;
  if (recentes.length >= 2) {
    const dias = diasEntre(
      recentes[0].data,
      recentes[recentes.length - 1].data,
    );
    const total = recentes.slice(1).reduce((s, a) => s + a.consumo, 0);
    if (dias > 0) consumoDia = Math.max(total, 0) / dias / 1000;
  }

  return {
    saldo: saldo / 1000,
    ultimaApuracao,
    ultimaCompra,
    consumoDia,
    diasRestantes: consumoDia ? Math.floor(saldo / 1000 / consumoDia) : null,
    consumoPorMov,
  };
}

/** Produtos com saldo e consumo, e o histórico recente de movimentos. */
export async function estoqueDoUsuario(userId: string, hoje: string) {
  const [produtos, movimentos] = await Promise.all([
    db
      .select({
        id: estoqueProduto.id,
        nome: estoqueProduto.nome,
        unidade: estoqueProduto.unidade,
      })
      .from(estoqueProduto)
      .where(eq(estoqueProduto.userId, userId))
      .orderBy(asc(estoqueProduto.nome)),
    db
      .select({
        id: estoqueMovimento.id,
        produtoId: estoqueMovimento.produtoId,
        data: estoqueMovimento.data,
        tipo: estoqueMovimento.tipo,
        milesimos: estoqueMovimento.quantidadeMilesimos,
      })
      .from(estoqueMovimento)
      .where(eq(estoqueMovimento.userId, userId))
      // No mesmo dia vale a ordem em que foram registrados.
      .orderBy(asc(estoqueMovimento.data), asc(estoqueMovimento.id)),
  ]);

  const porProduto = Map.groupBy(movimentos, (m) => m.produtoId);
  const consumos = new Map<number, number>();
  const lista: ProdutoEstoque[] = produtos.map((p) => {
    const { consumoPorMov, ...r } = calcularProduto(
      porProduto.get(p.id) ?? [],
      hoje,
    );
    for (const [id, c] of consumoPorMov) consumos.set(id, c);
    return { ...p, ...r };
  });

  const nomes = new Map(produtos.map((p) => [p.id, p]));
  const historico: MovimentoEstoque[] = movimentos
    .slice(-HISTORICO)
    .reverse()
    .flatMap((m) => {
      const p = nomes.get(m.produtoId);
      if (!p) return [];
      const consumo = consumos.get(m.id);
      return [
        {
          id: m.id,
          data: m.data,
          produtoId: m.produtoId,
          produto: p.nome,
          unidade: p.unidade,
          tipo: m.tipo,
          quantidade: m.milesimos / 1000,
          consumo: consumo === undefined ? null : consumo / 1000,
        },
      ];
    });

  return { produtos: lista, movimentos: historico };
}

/** Compras planejadas: as em aberto primeiro, depois as já compradas (mais recentes antes). */
export async function planosDoUsuario(userId: string): Promise<PlanoEstoque[]> {
  const planos = await db
    .select({
      id: estoquePlano.id,
      nome: estoquePlano.nome,
      compradoEm: estoquePlano.compradoEm,
      createdAt: estoquePlano.createdAt,
    })
    .from(estoquePlano)
    .where(eq(estoquePlano.userId, userId))
    .orderBy(
      sql`${estoquePlano.compradoEm} is not null`,
      desc(estoquePlano.compradoEm),
      desc(estoquePlano.id),
    );
  if (!planos.length) return [];
  const itens = await db
    .select({
      planoId: estoquePlanoItem.planoId,
      produtoId: estoquePlanoItem.produtoId,
      milesimos: estoquePlanoItem.quantidadeMilesimos,
      pego: estoquePlanoItem.pego,
    })
    .from(estoquePlanoItem)
    .where(
      inArray(
        estoquePlanoItem.planoId,
        planos.map((p) => p.id),
      ),
    );
  const porPlano = Map.groupBy(itens, (i) => i.planoId);
  return planos.map((p) => ({
    id: p.id,
    nome: p.nome,
    // Data no fuso do app, para bater com as demais datas.
    criadoEm: new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
    }).format(p.createdAt),
    compradoEm: p.compradoEm,
    itens: (porPlano.get(p.id) ?? []).map((i) => ({
      produtoId: i.produtoId,
      quantidade: i.milesimos / 1000,
      pego: i.pego,
    })),
  }));
}
