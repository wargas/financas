import { Suspense } from "react";
import {
  AbasCategorias,
  type AbaCategorias,
} from "@/components/categorias/abas-categorias";
import { CategoriasView } from "@/components/categorias/categorias-view";
import { RegrasCard } from "@/components/categorias/regras-card";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { resumoCategorias } from "@financas/core/categorias/queries";
import { hojeISO } from "@financas/core/datas";
import { regrasDoUsuario } from "@financas/core/regras/servico";
import { requireUser } from "@/lib/session";

export default function CategoriasPage({
  searchParams,
}: PageProps<"/categorias">) {
  return (
    <>
      <PageHeader atualizar titulo="Categorias" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense fallback={
            <EsqueletoPagina main={false} linhas={10} rotulo="Carregando as categorias" />
          }>
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/categorias">, "searchParams">) {
  const user = await requireUser();
  const ano = Number(hojeISO().slice(0, 4));
  const abaInicial: AbaCategorias =
    (await searchParams).aba === "regras" ? "regras" : "categorias";
  const [categorias, regras] = await Promise.all([
    resumoCategorias(user.id, ano),
    regrasDoUsuario(user.id),
  ]);
  // Sem categorias ainda, só a tela de começar (as regras precisam delas).
  if (!categorias.length) return <CategoriasView categorias={categorias} />;
  return (
    <AbasCategorias
      abaInicial={abaInicial}
      totalCategorias={categorias.length}
      totalRegras={regras.length}
      categorias={<CategoriasView categorias={categorias} />}
      regras={
        <RegrasCard
          regras={regras}
          categorias={categorias.map(({ id, nome, tipo }) => ({
            id,
            nome,
            tipo,
          }))}
        />
      }
    />
  );
}
