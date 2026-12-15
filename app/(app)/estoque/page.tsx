import { Suspense } from "react";
import { EstoqueView } from "@/components/estoque/estoque-view";
import { ABAS, type Aba } from "@/lib/estoque/tipos";
import { PageHeader } from "@/components/page-header";
import { hojeISO } from "@/lib/datas";
import { estoqueDoUsuario, planosDoUsuario } from "@/lib/estoque/queries";
import { requireUser } from "@/lib/session";

export default function EstoquePage({ searchParams }: PageProps<"/estoque">) {
  return (
    <>
      <PageHeader titulo="Estoque" />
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
}: Pick<PageProps<"/estoque">, "searchParams">) {
  const user = await requireUser();
  const { aba } = await searchParams;
  const abaInicial: Aba = ABAS.includes(aba as Aba) ? (aba as Aba) : "produtos";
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
      abaInicial={abaInicial}
    />
  );
}
