"use server";

import { refresh } from "next/cache";
import { executar } from "@/lib/resultado";
import { requireUser } from "@/lib/session";
import * as servico from "./servico";

export async function salvarProduto(input: {
  id?: number;
  nome: string;
  unidade: string;
}) {
  return executar(async () => {
    const user = await requireUser();
    await servico.salvarProduto(user.id, input);
    refresh();
  });
}

export async function excluirProduto(produtoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirProduto(user.id, produtoId);
    refresh();
  });
}

export async function criarProdutosSugeridos() {
  return executar(async () => {
    const user = await requireUser();
    await servico.criarProdutosSugeridos(user.id);
    refresh();
  });
}

export async function registrarMovimentos(input: {
  tipo: "compra" | "apuracao";
  data: string;
  itens: { produtoId: number; quantidade: number }[];
  planoId?: number;
}) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.registrarMovimentos(user.id, input);
    refresh();
    return r;
  });
}

export async function excluirMovimento(movimentoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirMovimento(user.id, movimentoId);
    refresh();
  });
}

export async function salvarPlano(input: {
  id?: number;
  nome: string;
  itens: { produtoId: number; quantidade: number }[];
}) {
  return executar(async () => {
    const user = await requireUser();
    const r = await servico.salvarPlano(user.id, input);
    refresh();
    return r;
  });
}

export async function excluirPlano(planoId: number) {
  return executar(async () => {
    const user = await requireUser();
    await servico.excluirPlano(user.id, planoId);
    refresh();
  });
}

export async function marcarItemPego(input: {
  planoId: number;
  produtoId: number;
  pego: boolean;
}) {
  return executar(async () => {
    const user = await requireUser();
    await servico.marcarItemPego(user.id, input);
    refresh();
  });
}
