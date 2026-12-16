import { Suspense } from "react";
import { EmprestimosView } from "@/components/emprestimos/emprestimos-view";
import { PageHeader } from "@/components/page-header";
import { hojeISO } from "@/lib/datas";
import { emprestimosDoUsuario } from "@/lib/emprestimos/queries";
import { requireUser } from "@/lib/session";

export default function EmprestimosPage() {
  return (
    <>
      <PageHeader titulo="Empréstimos" />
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
  const emprestimos = await emprestimosDoUsuario(user.id);
  return <EmprestimosView emprestimos={emprestimos} hoje={hojeISO()} />;
}
