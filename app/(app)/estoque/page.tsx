import { Suspense } from "react";
import { EstoqueView } from "@/components/estoque/estoque-view";
import { PageHeader } from "@/components/page-header";
import { hojeISO } from "@/lib/datas";
import { estoqueDoUsuario, planosDoUsuario } from "@/lib/estoque/queries";
import { requireUser } from "@/lib/session";

export default function EstoquePage() {
  return (
    <>
      <PageHeader titulo="Estoque" />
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
  const hoje = hojeISO();
  const [{ produtos, movimentos }, planos] = await Promise.all([
    estoqueDoUsuario(user.id, hoje),
    planosDoUsuario(user.id),
  ]);
  return (
    <EstoqueView
      produtos={produtos}
      movimentos={movimentos}
      planos={planos}
      hoje={hoje}
    />
  );
}
