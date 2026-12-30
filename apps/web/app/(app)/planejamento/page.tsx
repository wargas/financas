import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { PlanoGrid } from "@/components/plano-grid";
import { NovaCategoriaButton } from "@/components/categorias/nova-categoria-button";
import { Button } from "@/components/ui/button";
import { hojeISO } from "@financas/core/datas";
import { copiarAno } from "@/lib/planejamento/actions";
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
  const ano = Number(anoParam) || Number(hojeISO().slice(0, 4));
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Valores em R$. Clique em uma célula para editar a meta. Passe o mouse sobre um mês e use
            » para repetir o valor nos meses seguintes.
          </p>
          <div className="flex items-center gap-2">
            <form action={copiarAno.bind(null, ano - 1, ano)}>
              <Button type="submit" variant="ghost" size="sm">
                Copiar metas de {ano - 1}
              </Button>
            </form>
            <NovaCategoriaButton />
          </div>
        </div>
        <PlanoGrid key={`${ano}:${linhas.map((l) => `${l.id}-${l.nome}`).join(",")}`} ano={ano} linhas={linhas} />
      </main>
    </>
  );
}
