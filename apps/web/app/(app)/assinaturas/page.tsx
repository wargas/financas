import { Suspense } from "react";
import { AssinaturasView } from "@/components/assinaturas/assinaturas-view";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { ultimasCobrancas } from "@financas/core/assinaturas/cobrancas";
import { assinaturasDoUsuario, mesesLancados } from "@financas/core/assinaturas/queries";
import { listarCategorias } from "@financas/core/categorias/queries";
import { cartoesDoDespezzas } from "@financas/core/faturas/despezzas";
import { hojeISO } from "@financas/core/datas";
import { requireUser } from "@/lib/session";

export default function AssinaturasPage() {
  return (
    <>
      <PageHeader atualizar titulo="Assinaturas" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense
          fallback={
            <EsqueletoPagina
              main={false}
              cards={3}
              linhas={6}
              rotulo="Carregando as assinaturas"
            />
          }
        >
          <Conteudo />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const [assinaturas, categorias, lancados, cartoes, cobrancas] =
    await Promise.all([
      assinaturasDoUsuario(user.id),
      listarCategorias(user.id),
      mesesLancados(user.id),
      cartoesDoDespezzas(user.id),
      ultimasCobrancas(user.id),
    ]);
  return (
    <AssinaturasView
      assinaturas={assinaturas}
      categorias={categorias.filter((c) => c.tipo === "despesa")}
      lancados={lancados}
      cobrancas={cobrancas}
      cartoes={cartoes.map(({ id, nome, banco }) => ({ id, nome, banco }))}
      hoje={hojeISO()}
    />
  );
}
