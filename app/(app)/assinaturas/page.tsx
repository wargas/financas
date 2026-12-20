import { Suspense } from "react";
import { AssinaturasView } from "@/components/assinaturas/assinaturas-view";
import { PageHeader } from "@/components/page-header";
import { assinaturasDoUsuario, mesesLancados } from "@/lib/assinaturas/queries";
import { listarCategorias } from "@/lib/categorias/queries";
import { hojeISO } from "@/lib/datas";
import { requireUser } from "@/lib/session";

export default function AssinaturasPage() {
  return (
    <>
      <PageHeader titulo="Assinaturas" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense
          fallback={<p className="text-muted-foreground">Carregando…</p>}
        >
          <Conteudo />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const [assinaturas, categorias, lancados] = await Promise.all([
    assinaturasDoUsuario(user.id),
    listarCategorias(user.id),
    mesesLancados(user.id),
  ]);
  return (
    <AssinaturasView
      assinaturas={assinaturas}
      categorias={categorias.filter((c) => c.tipo === "despesa")}
      lancados={lancados}
      hoje={hojeISO()}
    />
  );
}
