import { Suspense } from "react";
import Link from "next/link";
import { LancamentosView } from "@/components/lancamentos/lancamentos-view";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { listarCategorias } from "@/lib/categorias/queries";
import { chaveMes, deslocarMes, formatarCompetencia, hojeISO, lerMes, nomeMes } from "@/lib/datas";
import { listarLancamentosDoMes, listarTags } from "@/lib/lancamentos/queries";
import type { VisaoMes } from "@/lib/lancamentos/tipos";
import { cn } from "@/lib/utils";
import { requireUser } from "@/lib/session";

export default function LancamentosPage({ searchParams }: PageProps<"/lancamentos">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Lançamentos" />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/lancamentos">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const am = lerMes(sp.mes);
  const visao: VisaoMes = sp.visao === "data" ? "data" : "competencia";
  const url = (mes: string, v: VisaoMes = visao) =>
    `/lancamentos?mes=${mes}${v === "data" ? "&visao=data" : ""}`;
  const [lancamentos, categorias, tags] = await Promise.all([
    listarLancamentosDoMes(user.id, am, visao),
    listarCategorias(user.id),
    listarTags(user.id),
  ]);
  // Novo lançamento: hoje se estiver vendo o mês atual, senão o dia 1º do mês exibido.
  const hoje = hojeISO();
  const dataPadrao = hoje.startsWith(chaveMes(am)) ? hoje : `${chaveMes(am)}-01`;

  return (
    <>
      <PageHeader titulo="Lançamentos">
        <nav className="inline-flex rounded-lg bg-muted p-0.5" aria-label="Agrupar por">
          {(
            [
              ["competencia", "Competência", "Lançamentos que pertencem a este mês no planejamento"],
              ["data", "Data", "Lançamentos com data neste mês"],
            ] as const
          ).map(([v, nome, dica]) => (
            <Link
              key={v}
              href={url(chaveMes(am), v)}
              title={dica}
              aria-current={visao === v ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
                visao === v && "bg-background text-foreground shadow-sm",
              )}
            >
              {nome}
            </Link>
          ))}
        </nav>
        <PeriodoNav
          rotulo={nomeMes(am)}
          rotuloCurto={formatarCompetencia(chaveMes(am))}
          anterior={url(chaveMes(deslocarMes(am, -1)))}
          proximo={url(chaveMes(deslocarMes(am, 1)))}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <LancamentosView
          key={`${chaveMes(am)}|${visao}`}
          visao={visao}
          lancamentos={lancamentos}
          categorias={categorias}
          tagsExistentes={tags}
          dataPadrao={dataPadrao}
        />
      </main>
    </>
  );
}
