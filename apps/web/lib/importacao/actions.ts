"use server";

import type { z } from "zod";
import { refresh } from "next/cache";
import { listarCategorias } from "@financas/core/categorias/queries";
import { listarOrigens, mensagemErroDespezzas, SemCredenciaisDespezzas } from "@financas/core/despezzas";
import { ErroDeUsuario, executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as caixa from "@financas/core/importacao/caixa";
import * as conciliacao from "@financas/core/importacao/conciliacao";
import { janelaConciliacao } from "@financas/core/configuracoes/preferencias";
import { lerConsulta } from "@financas/core/importacao/consulta";
import { itensParaImportar } from "@financas/core/importacao/despezzas";
import * as servico from "@financas/core/importacao/servico";
import type { ConsultaImportacao } from "@financas/core/importacao/tipos";

/** Importa os itens escolhidos (ver `servico.importarDoDespezzas`). */
export async function importarDoDespezzas(input: z.input<typeof servico.entradaImportacao>) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.importarDoDespezzas(user.id, input);
    refresh();
    return r;
  });
}

/** Marca ou desmarca transações do Despezzas como "sem efeito" (ver `servico.marcarSemEfeito`). */
export async function marcarSemEfeito(chaves: string[], semEfeito: boolean) {
  return executar(async () => {
    const user = await requireUser();
    return servico.marcarSemEfeito(user.id, chaves, semEfeito);
  });
}

/** Itens do Despezzas que podem ser o mesmo lançamento manual (ver `conciliacao`). */
export async function candidatosConciliacao(lancamentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    const [candidatos, janela] = await Promise.all([
      conciliacao.candidatosConciliacao(user.id, lancamentoId),
      janelaConciliacao(user.id),
    ]);
    return { candidatos, janela };
  });
}

/** Vincula o lançamento manual ao item escolhido do Despezzas. */
export async function conciliarLancamento(
  input: z.input<typeof conciliacao.entradaConciliacao>,
) {
  return executar(async () => {
    const user = await requireUser();
    const r = await conciliacao.conciliarLancamento(user.id, input);
    refresh();
    return r;
  });
}

/** Desfaz a conciliação do lançamento (volta a ser manual). */
export async function desfazerConciliacao(lancamentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await conciliacao.desfazerConciliacao(user.id, lancamentoId);
    refresh();
  });
}

/** Filtros da conciliação como o cliente manda (validados por `lerConsulta`). */
export type FiltrosConsulta = {
  de: string;
  ate: string;
  busca?: string | null;
  tipo?: string | null;
  origem?: string | null;
};

type Consultado<T> =
  | { estado: "ok"; itens: T[]; origens: Awaited<ReturnType<typeof listarOrigens>> | null }
  | { estado: "sem_credenciais" }
  | { estado: "erro"; mensagem: string };

async function consultar<T>(buscar: (consulta: ConsultaImportacao) => Promise<T[]>, filtros: FiltrosConsulta) {
  const user = await requireUser();
  const consulta = lerConsulta({ ...filtros });
  const [itens, origens] = await Promise.allSettled([buscar(consulta), listarOrigens(user.id)]);
  let r: Consultado<T>;
  if (itens.status === "fulfilled")
    r = { estado: "ok", itens: itens.value, origens: origens.status === "fulfilled" ? origens.value : null };
  else if (itens.reason instanceof SemCredenciaisDespezzas) r = { estado: "sem_credenciais" };
  else {
    if (!(itens.reason instanceof ErroDeUsuario)) console.error(itens.reason);
    r = { estado: "erro", mensagem: mensagemErroDespezzas(itens.reason) };
  }
  return { consulta, ...r };
}

/** Transações do Despezzas para conciliar com os lançamentos (com as categorias do app). */
export async function consultarParaLancamentos(filtros: FiltrosConsulta) {
  return executar(async () => {
    const user = await requireUser();
    const categorias = await listarCategorias(user.id);
    return {
      categorias,
      ...(await consultar((c) => itensParaImportar(user.id, c, categorias), filtros)),
    };
  });
}

/** Transações do Despezzas para conciliar com o fluxo de caixa. */
export async function consultarParaCaixa(filtros: FiltrosConsulta) {
  return executar(async () => {
    const user = await requireUser();
    return consultar((c) => caixa.itensParaCaixa(user.id, c), filtros);
  });
}

/** Lança no fluxo de caixa, sem lançamento (ver `caixa.lancarNoCaixa`). */
export async function lancarNoCaixa(filtros: FiltrosConsulta, input: z.input<typeof caixa.entradaNoCaixa>) {
  return executar(async () => {
    const user = await requireUser();
    const r = await caixa.lancarNoCaixa(user.id, lerConsulta({ ...filtros }), input);
    refresh();
    return r;
  });
}

/** Marca ou desmarca "sem efeito" no caixa (ver `caixa.semEfeitoNoCaixa`). */
export async function semEfeitoNoCaixa(chaves: string[], semEfeito: boolean) {
  return executar(async () => {
    const user = await requireUser();
    await caixa.semEfeitoNoCaixa(user.id, chaves, semEfeito);
  });
}

/** Desfaz a conciliação no caixa (ver `caixa.desfazerNoCaixa`). */
export async function desfazerNoCaixa(chaves: string[]) {
  return executar(async () => {
    const user = await requireUser();
    await caixa.desfazerNoCaixa(user.id, chaves);
    refresh();
  });
}

/** Transações do Despezzas que podem ser esta movimentação do caixa. */
export async function candidatosConciliacaoCaixa(movimentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    const [candidatos, janela] = await Promise.all([
      caixa.candidatosConciliacaoCaixa(user.id, movimentoId),
      janelaConciliacao(user.id),
    ]);
    return { candidatos, janela };
  });
}

/** Liga a movimentação do caixa à transação do Despezzas escolhida. */
export async function conciliarMovimentoCaixa(input: z.input<typeof caixa.entradaConciliacaoCaixa>) {
  return executar(async () => {
    const user = await requireUser();
    const r = await caixa.conciliarMovimentoCaixa(user.id, input);
    refresh();
    return r;
  });
}

/** Solta o vínculo da movimentação conciliada (ela volta a ser lançada à mão). */
export async function desfazerConciliacaoMovimento(movimentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await caixa.desfazerConciliacaoMovimento(user.id, movimentoId);
    refresh();
  });
}
