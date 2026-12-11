import { Suspense } from "react";
import { CaixaView } from "@/components/caixa/caixa-view";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { caixaDoMes, movimentosDoMes } from "@/lib/caixa/queries";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  hojeISO,
  lerMes,
  nomeMes,
} from "@/lib/datas";
import { requireUser } from "@/lib/session";

export default function CaixaPage({ searchParams }: PageProps<"/caixa">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Fluxo de caixa" />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/caixa">, "searchParams">) {
  const user = await requireUser();
  const am = lerMes((await searchParams).mes);
  const [caixa, anteriores] = await Promise.all([
    caixaDoMes(user.id, am),
    movimentosDoMes(user.id, deslocarMes(am, -1)),
  ]);
  // Nova movimentação: hoje se estiver vendo o mês atual, senão o dia 1º do mês exibido.
  const hoje = hojeISO();
  const dataPadrao = hoje.startsWith(caixa.mes) ? hoje : `${caixa.mes}-01`;
  const url = (n: number) => `/caixa?mes=${chaveMes(deslocarMes(am, n))}`;

  return (
    <>
      <PageHeader titulo="Fluxo de caixa">
        <PeriodoNav
          rotulo={nomeMes(am)}
          rotuloCurto={formatarCompetencia(caixa.mes)}
          anterior={url(-1)}
          proximo={url(1)}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        {/* Recomeça o formulário a cada mês. */}
        <CaixaView
          key={caixa.mes}
          caixa={caixa}
          anteriores={anteriores}
          dataPadrao={dataPadrao}
        />
      </main>
    </>
  );
}
