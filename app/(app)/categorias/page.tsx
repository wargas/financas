import { Suspense } from "react";
import { CategoriasView } from "@/components/categorias/categorias-view";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { resumoCategorias } from "@/lib/categorias/queries";
import { hojeISO } from "@/lib/datas";
import { requireUser } from "@/lib/session";

export default function CategoriasPage() {
  return (
    <>
      <PageHeader titulo="Categorias" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense fallback={
            <EsqueletoPagina main={false} linhas={10} rotulo="Carregando as categorias" />
          }>
          <Conteudo />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const ano = Number(hojeISO().slice(0, 4));
  const categorias = await resumoCategorias(user.id, ano);
  return <CategoriasView categorias={categorias} ano={ano} />;
}
