import { corpo, rota } from "@/lib/api/rota";
import { ErroDeUsuario } from "@/lib/resultado";
import { listarCategorias } from "@/lib/categorias/queries";
import { mensagemErroDespezzas } from "@/lib/despezzas";
import { lerConsulta } from "@/lib/importacao/consulta";
import { itensParaImportar } from "@/lib/importacao/despezzas";
import { importarDoDespezzas } from "@/lib/importacao/servico";

/** Itens do Despezzas para importar: `?dia=` ou `?busca=&de=&ate=`. */
export const GET = rota(async ({ req, user }) => {
  const consulta = lerConsulta(Object.fromEntries(req.nextUrl.searchParams));
  const categorias = await listarCategorias(user.id);
  const itens = await itensParaImportar(user.id, consulta, categorias).catch((e) => {
    throw new ErroDeUsuario(mensagemErroDespezzas(e));
  });
  return { consulta, itens };
});

/** Importa: `{ consulta, itens: [{ chave, categoriaId, aVista?, competencia? }] }`. */
export const POST = rota(async ({ req, user }) => {
  return importarDoDespezzas(user.id, (await corpo(req)) as Parameters<typeof importarDoDespezzas>[1]);
});
