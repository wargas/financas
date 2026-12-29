import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { despezzasSemEfeito, mapeamentoDespezzas } from "@/lib/db/schema";
import type { OpcaoCategoria } from "@/lib/categorias/tipos";
import { regraPara } from "@/lib/regras/aplicar";
import { regrasBase } from "@/lib/regras/servico";
import { buscarTransacoes, type DespezzasTransacao } from "@/lib/despezzas";
import { somarMesesISO } from "@/lib/datas";
import { chavesJaImportadas } from "./chaves";
import { assinaturasDosItens, type AssinaturaDoItem } from "./assinaturas";
import { lancamentosConciliaveis } from "./manuais";
import { daOrigem, type CompraParcelada, type ConsultaImportacao, type ItemImportacao, type NaturezaItem } from "./tipos";

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/** Chave estável de uma ocorrência: recorrências projetadas repetem o id em datas diferentes. */
export const chaveExterna = (t: DespezzasTransacao) =>
  `despezzas:${t.id}:${t.projected_date.slice(0, 10)}`;

/** Título sem o sufixo de parcela que alguns bancos acrescentam ("Loja 1/2", "Loja PARC 03/10"). */
const tituloDaCompra = (titulo: string) =>
  titulo.replace(/[\s-]*\(?(?:parc(?:ela)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\)?\s*$/i, "").trim() || titulo;

type ItemBase = Omit<
  ItemImportacao,
  "jaImportado" | "semEfeito" | "importadoAVista" | "parcelaJaImportada" | "categoriaSugerida" | "conciliaveis" | "assinatura"
>;

const ehParcela = (t: DespezzasTransacao) =>
  t.type === "PARCELLED" && t.installments > 1 && !!t.installment_number;

/** Data da compra estimada a partir da parcela (data da parcela − (n − 1) meses). */
const dataCompraEstimada = (t: DespezzasTransacao) =>
  somarMesesISO(t.date.slice(0, 10), -(t.installment_number! - 1));

function fimDoMes(iso: string) {
  const [a, m] = iso.split("-").map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * No Despezzas cada parcela é um lançamento com id próprio, datado no mês dela.
 * Para importar a compra inteira (competência), buscamos de uma vez todas as
 * parcelas no intervalo das compras envolvidas e agrupamos as irmãs: mesmo
 * cartão/conta, título, mês da compra e nº de parcelas, com valores que diferem
 * no máximo pelo arredondamento (a 1ª parcela costuma levar alguns centavos a mais).
 * A chave da compra é o id da 1ª parcela, igual para todas as irmãs.
 */
async function comprasDasParcelas(userId: string, parcelas: DespezzasTransacao[]) {
  const inicio = parcelas.map((p) => dataCompraEstimada(p).slice(0, 7) + "-01").sort()[0];
  const fim = parcelas
    .map((p) => fimDoMes(somarMesesISO(dataCompraEstimada(p), p.installments - 1)))
    .sort()
    .at(-1)!;
  const todas = await buscarTransacoes(userId, { de: inicio, ate: fim, tipos: ["PARCELLED"] });

  const grupos = new Map<string, DespezzasTransacao[]>();
  for (const t of [...todas, ...parcelas].filter(ehParcela)) {
    const k = [
      t.credit_card?.id ?? t.account?.id ?? "",
      normalizar(tituloDaCompra(t.title)),
      dataCompraEstimada(t).slice(0, 7),
      t.installments,
      t.is_expense,
    ].join("|");
    const g = grupos.get(k) ?? [];
    if (!g.some((x) => x.id === t.id)) g.push(t);
    grupos.set(k, g);
  }

  const compras = new Map<string, CompraParcelada>(); // id da parcela → compra
  for (const grupo of grupos.values()) {
    const n = grupo[0].installments;
    // Separa compras distintas do mesmo grupo pelo valor da parcela.
    const porValor = [...grupo].sort((a, b) => a.total - b.total);
    const conjuntos: DespezzasTransacao[][] = [];
    for (const t of porValor) {
      const atual = conjuntos.at(-1);
      if (atual && t.total - atual[0].total <= n) atual.push(t);
      else conjuntos.push([t]);
    }
    // Compras idênticas (mesmo valor) repetem o nº da parcela: a k-ésima ocorrência
    // de cada parcela vai para a k-ésima compra, em ordem estável.
    const compraveis = conjuntos.flatMap((conj) => {
      const porNumero = new Map<number, DespezzasTransacao[]>();
      for (const t of conj) porNumero.set(t.installment_number!, [...(porNumero.get(t.installment_number!) ?? []), t]);
      const separadas: DespezzasTransacao[][] = [];
      for (const lista of porNumero.values()) {
        lista.sort((a, b) => b.total - a.total || a.id.localeCompare(b.id));
        lista.forEach((t, k) => (separadas[k] ??= []).push(t));
      }
      return separadas;
    });
    for (const conj of compraveis) {
      const ordenadas = conj.sort((a, b) => a.installment_number! - b.installment_number!);
      const primeira = ordenadas[0];
      const base = ordenadas.at(-1)!.total; // parcelas seguintes não levam o arredondamento
      const faltantes = Math.max(0, n - ordenadas.length);
      const compra: CompraParcelada = {
        chave: `despezzas-compra:${primeira.id}`,
        titulo: tituloDaCompra(primeira.title),
        data: primeira.installment_number === 1 ? primeira.date.slice(0, 10) : dataCompraEstimada(primeira),
        valor: (ordenadas.reduce((s, t) => s + t.total, 0) + faltantes * base) / 100,
        parcelas: n,
        chavesParcelas: ordenadas.map(chaveExterna),
      };
      for (const t of ordenadas) compras.set(t.id, compra);
    }
  }
  return compras;
}

function natureza(t: DespezzasTransacao): NaturezaItem {
  if (t.type === "TRANSFER") return "transferencia";
  if (t.is_bill_payment) return "fatura";
  if (t.is_previous_balance) return "saldo_anterior";
  return "normal";
}

function paraItem(t: DespezzasTransacao, compra: CompraParcelada | null): ItemBase {
  return {
    chave: chaveExterna(t),
    titulo: t.title,
    descricao: t.description,
    data: t.projected_date.slice(0, 10), // meia-noite UTC = data do lançamento
    valor: t.total / 100,
    tipo: t.is_expense ? "despesa" : "receita",
    // Compras no cartão são sempre pagas (quem tem ciclo de pagamento é a fatura).
    pago: t.paid || !!t.credit_card,
    origem: t.credit_card?.name ?? t.account?.name ?? null,
    origemId: t.credit_card?.id ?? t.account?.id ?? null,
    formaPagamento: t.credit_card ? "cartao" : "a_vista",
    parcela: t.installments > 1 && t.installment_number ? `${t.installment_number}/${t.installments}` : null,
    despezzasCategoriaId: t.category?.id ?? t.category_id,
    despezzasCategoria: t.category?.name ?? null,
    natureza: natureza(t),
    compra,
  };
}

/** externo_ids que indicam se o item (ou a compra dele) já está no app. */
export const chavesRelacionadas = (i: ItemBase) =>
  i.compra ? [i.chave, i.compra.chave, ...i.compra.chavesParcelas] : [i.chave];

/** Converte os lançamentos do Despezzas, anexando a compra completa às parcelas. */
export async function montarItens(userId: string, transacoes: DespezzasTransacao[]): Promise<ItemBase[]> {
  const parcelas = transacoes.filter(ehParcela);
  const compras = parcelas.length ? await comprasDasParcelas(userId, parcelas) : new Map<string, CompraParcelada>();
  return transacoes.map((t) => paraItem(t, compras.get(t.id) ?? null));
}

const daAssinatura = (a: AssinaturaDoItem | undefined) =>
  a ? { id: a.assinaturaId, descricao: a.descricao, competencia: a.competencia } : null;

/** Busca no Despezzas e cruza com o que já foi importado e com os vínculos de categoria. */
export async function itensParaImportar(
  userId: string,
  consulta: ConsultaImportacao,
  categorias: OpcaoCategoria[],
): Promise<ItemImportacao[]> {
  const transacoes = (await buscarTransacoes(userId, consulta)).filter((t) => daOrigem(t, consulta.tipoOrigem));
  const itens = await montarItens(userId, transacoes);
  if (!itens.length) return [];

  const [jaImportados, mapeamentos, semEfeito, regras, assinaturas] = await Promise.all([
    chavesJaImportadas(userId, itens.flatMap(chavesRelacionadas)),
    db
      .select({ de: mapeamentoDespezzas.despezzasCategoriaId, para: mapeamentoDespezzas.categoriaId })
      .from(mapeamentoDespezzas)
      .where(eq(mapeamentoDespezzas.userId, userId)),
    db
      .select({ chave: despezzasSemEfeito.chave })
      .from(despezzasSemEfeito)
      .where(and(eq(despezzasSemEfeito.userId, userId), inArray(despezzasSemEfeito.chave, itens.map((i) => i.chave))))
      .then((r) => new Set(r.map((x) => x.chave))),
    regrasBase(userId),
    assinaturasDosItens(userId, itens),
  ]);
  const vinculo = new Map(mapeamentos.map((m) => [m.de, m.para]));
  const porNome = new Map(categorias.map((c) => [`${c.tipo}:${normalizar(c.nome)}`, c.id]));
  const tipoDe = new Map(categorias.map((c) => [c.id, c.tipo]));

  const completos = itens.map((i) => {
    const lembrada = i.despezzasCategoriaId ? vinculo.get(i.despezzasCategoriaId) : undefined;
    // Regra de categorização primeiro; depois a categoria lembrada do Despezzas e a de mesmo nome.
    const sugerida =
      regraPara(i.titulo, i.tipo, regras)?.categoriaId ??
      (lembrada && tipoDe.get(lembrada) === i.tipo ? lembrada : undefined) ??
      (i.despezzasCategoria ? porNome.get(`${i.tipo}:${normalizar(i.despezzasCategoria)}`) : undefined) ??
      null;
    const importadoAVista = !!i.compra && jaImportados.has(i.compra.chave);
    return {
      ...i,
      jaImportado: jaImportados.has(i.chave) || importadoAVista,
      semEfeito: semEfeito.has(i.chave),
      importadoAVista,
      parcelaJaImportada: !!i.compra?.chavesParcelas.some((c) => jaImportados.has(c)),
      categoriaSugerida: sugerida,
      assinatura: daAssinatura(assinaturas.get(i.chave)),
    };
  });
  // Itens que podem já ter sido lançados à mão: oferece conciliar em vez de importar.
  const conciliaveis = await lancamentosConciliaveis(userId, completos);
  return completos.map((i) => ({ ...i, conciliaveis: conciliaveis.get(i.chave) ?? [] }));
}
