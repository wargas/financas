import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { PlanoGrid } from "@/components/plano-grid";
import { hojeISO } from "@financas/core/datas";
import { carregarPlano } from "@financas/core/planejamento/queries";
import { requireUser } from "@/lib/session";

export default function PlanejamentoPage({ searchParams }: PageProps<"/planejamento">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Planejamento" />
          <EsqueletoPagina barra tabela rotulo="Carregando o planejamento" />
        </>
      }
    >
      <Planejamento searchParams={searchParams} />
    </Suspense>
  );
}

async function Planejamento({ searchParams }: Pick<PageProps<"/planejamento">, "searchParams">) {
  const user = await requireUser();
  const { ano: anoParam } = await searchParams;
  const hoje = hojeISO();
  const ano = Number(anoParam) || Number(hoje.slice(0, 4));
  // Só no ano atual a grade destaca o mês de hoje.
  const mesAtual = ano === Number(hoje.slice(0, 4)) ? Number(hoje.slice(5, 7)) : null;
  const linhas = await carregarPlano(user.id, ano);

  return (
    <>
      <PageHeader atualizar titulo="Planejamento">
        <PeriodoNav
          rotulo={String(ano)}
          anterior={`/planejamento?ano=${ano - 1}`}
          proximo={`/planejamento?ano=${ano + 1}`}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <PlanoGrid
          key={`${ano}:${linhas.map((l) => `${l.id}-${l.nome}`).join(",")}`}
          ano={ano}
          mesAtual={mesAtual}
          linhas={linhas}
        />
      </main>
    </>
  );
}
