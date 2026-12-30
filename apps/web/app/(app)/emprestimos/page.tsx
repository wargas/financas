import { Suspense } from "react";
import {
  EmprestimosView,
  type AbaEmprestimos,
} from "@/components/emprestimos/emprestimos-view";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { hojeISO } from "@financas/core/datas";
import { emprestimosDoUsuario } from "@financas/core/emprestimos/queries";
import { requireUser } from "@/lib/session";

export default function EmprestimosPage({
  searchParams,
}: PageProps<"/emprestimos">) {
  return (
    <>
      <PageHeader atualizar titulo="Empréstimos" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense
          fallback={
            <EsqueletoPagina
              main={false}
              cards={3}
              linhas={4}
              rotulo="Carregando os empréstimos"
            />
          }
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
