import { Suspense } from "react";
import {
  EmprestimosView,
  type AbaEmprestimos,
} from "@/components/emprestimos/emprestimos-view";
import { PageHeader } from "@/components/page-header";
import { hojeISO } from "@/lib/datas";
import { emprestimosDoUsuario } from "@/lib/emprestimos/queries";
import { requireUser } from "@/lib/session";

export default function EmprestimosPage({
  searchParams,
}: PageProps<"/emprestimos">) {
  return (
    <>
      <PageHeader titulo="Empréstimos" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense
          fallback={<p className="text-muted-foreground">Carregando…</p>}
        >
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/emprestimos">, "searchParams">) {
  const user = await requireUser();
  const [emprestimos, sp] = await Promise.all([
    emprestimosDoUsuario(user.id),
    searchParams,
  ]);
  const abaInicial: AbaEmprestimos =
    sp.aba === "grafico" ? "grafico" : "emprestimos";
  return (
    <EmprestimosView
      emprestimos={emprestimos}
      hoje={hojeISO()}
      abaInicial={abaInicial}
    />
  );
}
