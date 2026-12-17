import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { RelatorioView, type AbaRelatorio } from "@/components/relatorio/relatorio-view";
import { hojeISO } from "@/lib/datas";
import { relatorioMetas } from "@/lib/relatorio/queries";
import { requireUser } from "@/lib/session";

export default function RelatorioPage({ searchParams }: PageProps<"/relatorio">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Relatório de metas" />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/relatorio">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const param = Number(sp.ano);
  const abaInicial: AbaRelatorio = sp.aba === "grafico" ? "grafico" : "tabela";
  const ano = Number.isInteger(param) && param >= 2000 && param <= 2100 ? param : Number(hojeISO().slice(0, 4));
  const dados = await relatorioMetas(user.id, ano);

  return (
    <>
      <PageHeader titulo="Relatório de metas">
        <PeriodoNav
          rotulo={String(ano)}
          anterior={`/relatorio?ano=${ano - 1}`}
          proximo={`/relatorio?ano=${ano + 1}`}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <RelatorioView key={ano} dados={dados} abaInicial={abaInicial} />
      </main>
    </>
  );
}
