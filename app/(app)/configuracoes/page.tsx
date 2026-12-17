import { Suspense } from "react";
import { DespezzasForm } from "@/components/configuracoes/despezzas-form";
import { PageHeader } from "@/components/page-header";
import { credencialDespezzas } from "@/lib/configuracoes/despezzas";
import { requireUser } from "@/lib/session";

const TITULO = "Configurações";

export default function ConfiguracoesPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const credencial = await credencialDespezzas(user.id);
  return (
    <>
      <PageHeader titulo={TITULO} />
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <DespezzasForm credencial={credencial} />
      </main>
    </>
  );
}
