import "server-only";

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  despezzasCredencial,
  despezzasEspelhoCartao,
  despezzasEspelhoConta,
  despezzasEspelhoStatus,
  despezzasEspelhoTransacao,
} from "@/lib/db/schema";
import {
  clienteDespezzas,
  mensagemErroDespezzas,
  type ClienteDespezzas,
  type DespezzasTransacao,
} from "@/lib/despezzas";
import { hojeISO, somarDiasISO, somarMesesISO } from "@/lib/datas";
import {
  atualizarFaturasDasCompras,
  type FaturaAtualizada,
} from "@/lib/faturas/despezzas";
import { notificarNovasTransacoes } from "@/lib/notificacoes/despezzas";

// Copia do Despezzas para o banco as transações, contas e cartões de um usuário
// (ver as tabelas despezzas_espelho_* em lib/db/schema.ts). A API devolve tudo de
// um período numa resposta só, então a cópia é completa: cada sincronização troca
// o que estava guardado pelo que veio, numa transação (quem lê nunca vê o meio).

/** Meses para trás e para a frente de hoje cobertos pelo espelho. */
export const MESES_ANTES = 36;
export const MESES_DEPOIS = 24;
/** As transações são pedidas em blocos deste tamanho (meses). */
const MESES_POR_PEDIDO = 12;
const LINHAS_POR_INSERT = 500;
/**
 * Só avisa de transações novas datadas de até tantos dias atrás (e não futuras):
 * as que entram pelas bordas do período espelhado, quando o mês vira, não são
 * novidade.
 */
const DIAS_AVISO = 45;

export type ResultadoSincronizacao =
  | {
      ok: true;
      de: string;
      ate: string;
      transacoes: number;
      contas: number;
      cartoes: number;
      ms: number;
      /** Transações que não estavam no espelho (só conta a partir da 2ª sincronização). */
      novas: number;
      /** Se o aviso das novas foi mandado; o erro, se falhou. */
      notificado: boolean;
      erroNotificacao?: string;
      /** Faturas abertas atualizadas por causa de compras novas no cartão. */
      faturas: number;
      erroFaturas?: string;
    }
  | { ok: false; erro: string; ms: number };

const inicioDoMes = (iso: string) => `${iso.slice(0, 7)}-01`;
function fimDoMes(iso: string) {
  const [a, m] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(ultimo).padStart(2, "0")}`;
}

/** Período espelhado, a partir de hoje. */
export function periodoDoEspelho(hoje = hojeISO()) {
  return {
    de: inicioDoMes(somarMesesISO(hoje, -MESES_ANTES)),
    ate: fimDoMes(somarMesesISO(hoje, MESES_DEPOIS)),
  };
}

type Lista<T> = T[] | { data: T[] };
const itens = <T>(d: Lista<T>) => (Array.isArray(d) ? d : d.data);

async function buscarTudo(
  despezzas: ClienteDespezzas,
  de: string,
  ate: string,
) {
  const [contas, cartoes] = await Promise.all([
    despezzas.get<Lista<{ id: string }>>("/v1/accounts"),
    despezzas.get<Lista<{ id: string }>>("/v1/credit-card"),
  ]);
  const transacoes: DespezzasTransacao[] = [];
  // Em sequência: a API limita as requisições por minuto.
  for (let ini = de; ini <= ate; ini = somarMesesISO(ini, MESES_POR_PEDIDO)) {
    const fim = fimDoMes(somarMesesISO(ini, MESES_POR_PEDIDO - 1));
    const { data } = await despezzas.get<Lista<DespezzasTransacao>>(
      "/v1/transactions",
      {
        params: {
          date_start: ini,
          date_end: fim < ate ? fim : ate,
          order_by: "date",
          order: "asc",
        },
      },
    );
    transacoes.push(...itens(data));
  }
  return {
    contas: itens(contas.data),
    cartoes: itens(cartoes.data),
    transacoes,
  };
}

/** Sincroniza o espelho de um usuário. Não lança: o erro fica registrado no status. */
export async function sincronizarUsuario(
  userId: string,
): Promise<ResultadoSincronizacao> {
  const inicio = Date.now();
  const { de, ate } = periodoDoEspelho();
  try {
    const despezzas = await clienteDespezzas(userId);
    const { contas, cartoes, transacoes } = await buscarTudo(
      despezzas,
      de,
      ate,
    );

    // A mesma ocorrência pode vir em dois blocos? Não deveria; garante a chave única.
    const unicas = new Map<string, DespezzasTransacao>();
    for (const t of transacoes) unicas.set(`${t.id}|${t.date.slice(0, 10)}`, t);
    const linhas = [...unicas.values()].map((t) => ({
      userId,
      despezzasId: t.id,
      data: t.date.slice(0, 10),
      tipo: t.type,
      titulo: (t.title ?? "").slice(0, 512),
      descricao: t.description,
      contaId: t.account?.id ?? null,
      cartaoId: t.credit_card?.id ?? null,
      dados: t,
    }));

    const hoje = hojeISO();
    const desde = somarDiasISO(hoje, -DIAS_AVISO);
    let novas: DespezzasTransacao[] = [];

    await db.transaction(async (tx) => {
      // O que já estava espelhado, para achar as novas. Na primeira sincronização
      // (sem nada guardado) tudo seria "novo": não conta.
      const anteriores = await tx
        .select({
          id: despezzasEspelhoTransacao.despezzasId,
          data: despezzasEspelhoTransacao.data,
        })
        .from(despezzasEspelhoTransacao)
        .where(eq(despezzasEspelhoTransacao.userId, userId));
      if (anteriores.length) {
        const vistas = new Set(anteriores.map((a) => `${a.id}|${a.data}`));
        novas = [...unicas.entries()]
          .filter(([chave, t]) => {
            const data = t.date.slice(0, 10);
            return (
              !vistas.has(chave) &&
              data >= desde &&
              data <= hoje &&
              !t.is_hidden_duplicate
            );
          })
          .map(([, t]) => t);
      }

      await tx
        .delete(despezzasEspelhoTransacao)
        .where(eq(despezzasEspelhoTransacao.userId, userId));
      for (let i = 0; i < linhas.length; i += LINHAS_POR_INSERT)
        await tx
          .insert(despezzasEspelhoTransacao)
          .values(linhas.slice(i, i + LINHAS_POR_INSERT));

      await tx
        .delete(despezzasEspelhoConta)
        .where(eq(despezzasEspelhoConta.userId, userId));
      if (contas.length)
        await tx
          .insert(despezzasEspelhoConta)
          .values(contas.map((c) => ({ userId, despezzasId: c.id, dados: c })));

      await tx
        .delete(despezzasEspelhoCartao)
        .where(eq(despezzasEspelhoCartao.userId, userId));
      if (cartoes.length)
        await tx
          .insert(despezzasEspelhoCartao)
          .values(
            cartoes.map((c) => ({ userId, despezzasId: c.id, dados: c })),
          );

      const agora = new Date();
      const status = {
        de,
        ate,
        sincronizadoEm: agora,
        transacoes: linhas.length,
        tentadoEm: agora,
        erro: null,
      };
      await tx
        .insert(despezzasEspelhoStatus)
        .values({ userId, ...status })
        .onDuplicateKeyUpdate({ set: status });
    });

    // O espelho já está gravado: falhas daqui em diante não desfazem a sincronização.
    const mensagemDe = (e: unknown) =>
      e instanceof Error ? e.message : String(e);

    // Compra nova no cartão: a fatura aberta daquele cartão mudou.
    let faturas: FaturaAtualizada[] = [];
    let erroFaturas: string | undefined;
    try {
      faturas = await atualizarFaturasDasCompras(userId, novas);
    } catch (e) {
      erroFaturas = mensagemDe(e);
    }

    let notificado = false;
    let erroNotificacao: string | undefined;
    try {
      notificado = await notificarNovasTransacoes(userId, novas, faturas);
    } catch (e) {
      erroNotificacao = mensagemDe(e);
    }

    return {
      ok: true,
      de,
      ate,
      transacoes: linhas.length,
      contas: contas.length,
      cartoes: cartoes.length,
      ms: Date.now() - inicio,
      novas: novas.length,
      notificado,
      erroNotificacao,
      faturas: faturas.length,
      erroFaturas,
    };
  } catch (e) {
    const erro = mensagemErroDespezzas(e);
    // Mantém o que já estava espelhado; só registra a falha.
    await db
      .insert(despezzasEspelhoStatus)
      .values({ userId, tentadoEm: new Date(), erro })
      .onDuplicateKeyUpdate({ set: { tentadoEm: new Date(), erro } })
      .catch(() => {});
    return { ok: false, erro, ms: Date.now() - inicio };
  }
}

/** Usuários com credenciais do Despezzas cadastradas. */
export async function usuariosComCredenciais() {
  const rows = await db
    .select({ userId: despezzasCredencial.userId })
    .from(despezzasCredencial);
  return rows.map((r) => r.userId);
}

/** Apaga o espelho de um usuário (ex.: ao remover as credenciais). */
export async function apagarEspelho(userId: string) {
  await db.transaction(async (tx) => {
    for (const t of [
      despezzasEspelhoTransacao,
      despezzasEspelhoConta,
      despezzasEspelhoCartao,
      despezzasEspelhoStatus,
    ])
      await tx.delete(t).where(sql`${t.userId} = ${userId}`);
  });
}
