import { Suspense } from "react";
import { CategoriasView } from "@/components/categorias/categorias-view";
import { RegrasCard } from "@/components/categorias/regras-card";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { resumoCategorias } from "@/lib/categorias/queries";
import { hojeISO } from "@/lib/datas";
import { regrasDoUsuario } from "@/lib/regras/servico";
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
  const [categorias, regras] = await Promise.all([
    resumoCategorias(user.id, ano),
    regrasDoUsuario(user.id),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <CategoriasView categorias={categorias} ano={ano} />
      {categorias.length > 0 && (
        <RegrasCard
          regras={regras}
          categorias={categorias.map(({ id, nome, tipo }) => ({ id, nome, tipo }))}
        />
      )}
    </div>
  );
}
