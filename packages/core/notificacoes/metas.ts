import "server-only";

import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { alertaMeta, categoria, lancamento, metaMensal } from "../db/schema";
import {
  chaveMes,
  deslocarMes,
  hojeISO,
  lerMes,
  type AnoMes,
} from "../datas";
import { linkDoApp } from "./link";
import { mensagemMetasEstouradas, type MetaEstourada } from "./mensagem-metas";
import { configuracaoWhatsapp, enviarTexto } from "./whatsapp";

// Aviso pelo WhatsApp quando o lançado de uma despesa passa da meta do mês (por
// competência, sem os "sem efeito"), uma vez por categoria e mês. Olha o mês atual
// e o anterior: os futuros ainda são planejamento.

const linkDoMes = (mes: string) => linkDoApp(`/?mes=${mes}`);

/** Despesas com meta que o lançado passou no mês. */
export async function estouradasNoMes(
  userId: string,
  am: AnoMes,
): Promise<(MetaEstourada & { categoriaId: number })[]> {
  const inicio = `${chaveMes(am)}-01`;
  const fim = `${chaveMes(deslocarMes(am, 1))}-01`;
  const metas = await db
    .select({
      categoriaId: metaMensal.categoriaId,
      nome: categoria.nome,
      meta: metaMensal.valorCentavos,
    })
    .from(metaMensal)
    .innerJoin(categoria, eq(categoria.id, metaMensal.categoriaId))
    .where(
      and(
        eq(categoria.userId, userId),
        eq(categoria.tipo, "despesa"),
        eq(metaMensal.ano, am.ano),
        eq(metaMensal.mes, am.mes),
        gte(metaMensal.valorCentavos, 1),
      ),
    );
  if (!metas.length) return [];
  const lancado = await db
    .select({
      categoriaId: lancamento.categoriaId,
      total: sql<string>`sum(${lancamento.valorCentavos})`,
    })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.userId, userId),
        eq(lancamento.semEfeito, false),
        inArray(
          lancamento.categoriaId,
          metas.map((m) => m.categoriaId),
        ),
        gte(lancamento.competencia, inicio),
        lt(lancamento.competencia, fim),
      ),
    )
    .groupBy(lancamento.categoriaId);
  const total = new Map(lancado.map((l) => [l.categoriaId, Number(l.total)]));
  return metas.flatMap((m) => {
    const t = total.get(m.categoriaId) ?? 0;
    return t > m.meta
      ? [
          {
            categoriaId: m.categoriaId,
            categoria: m.nome,
            mes: chaveMes(am),
            lancado: t / 100,
            meta: m.meta / 100,
          },
        ]
      : [];
  });
}

/**
 * Manda (numa mensagem só) as metas estouradas do mês atual e do anterior que
 * ainda não foram avisadas. Devolve quantas avisou. Sem WhatsApp configurado ou
 * com o aviso desligado, nada.
 */
export async function avisarMetasEstouradas(userId: string) {
  const config = await configuracaoWhatsapp(userId);
  if (!config?.metasEstouradas) return 0;

  const atual = lerMes(hojeISO().slice(0, 7));
  const meses = [deslocarMes(atual, -1), atual];
  const estouradas = (
    await Promise.all(meses.map((am) => estouradasNoMes(userId, am)))
  ).flat();
  if (!estouradas.length) return 0;

  // Reserva o aviso antes de mandar: duas verificações ao mesmo tempo não
  // avisam duas vezes (a segunda bate no índice único).
  const novas: typeof estouradas = [];
  for (const e of estouradas) {
    const [r] = await db
      .insert(alertaMeta)
      .ignore()
      .values({
        userId,
        categoriaId: e.categoriaId,
        mes: `${e.mes}-01`,
        lancadoCentavos: Math.round(e.lancado * 100),
        metaCentavos: Math.round(e.meta * 100),
      });
    if (r.affectedRows > 0) novas.push(e);
  }
  if (!novas.length) return 0;

  try {
    await enviarTexto(
      config.token,
      config.telefone,
      mensagemMetasEstouradas(novas, linkDoMes),
    );
  } catch (e) {
    // Não mandou: libera para tentar de novo na próxima mudança.
    for (const n of novas)
      await db
        .delete(alertaMeta)
        .where(
          and(
            eq(alertaMeta.userId, userId),
            eq(alertaMeta.categoriaId, n.categoriaId),
            eq(alertaMeta.mes, `${n.mes}-01`),
          ),
        );
    throw e;
  }
  return novas.length;
}

/** Roda uma tarefa depois da resposta da requisição (no app, o after() do Next). */
export type AgendadorDepois = (tarefa: () => Promise<unknown>) => void;

// Em globalThis: o app registra uma vez e vale para todos os bundles do processo.
const CHAVE = Symbol.for("financas.agendadorDepois");
type ComAgendador = { [CHAVE]?: AgendadorDepois };

/** O app registra aqui o after() do Next; o core não depende do Next. */
export function definirAgendadorDepois(agendar: AgendadorDepois) {
  (globalThis as ComAgendador)[CHAVE] = agendar;
}

/**
 * Agenda a verificação para depois da resposta (não atrasa quem lançou e já vê
 * a mudança gravada). Sem agendador registrado, ou fora de uma requisição
 * (scripts, sincronizador), não faz nada: o sincronizador confere as metas a
 * cada rodada, e quem precisar chama avisarMetasEstouradas.
 */
export function agendarAvisoMetas(userId: string) {
  const agendar = (globalThis as ComAgendador)[CHAVE];
  if (!agendar) return;
  try {
    agendar(() =>
      avisarMetasEstouradas(userId).catch((e) =>
        console.error("[metas] aviso pelo WhatsApp falhou:", e),
      ),
    );
  } catch {
    // Sem requisição em andamento.
  }
}
