import { Suspense } from "react";
import { DuplicadosAviso } from "@/components/lancamentos/duplicados-aviso";
import { LancamentosView } from "@/components/lancamentos/lancamentos-view";
import { ConciliarDespezzas } from "@/components/importacao/conciliar-despezzas";
import { PageHeader } from "@/components/page-header";
import { SeletorMeses } from "@/components/lancamentos/seletor-meses";
import { VisaoNav } from "@/components/lancamentos/visao-nav";
import { listarCategorias } from "@/lib/categorias/queries";
import { chaveMes, hojeISO, lerMeses } from "@/lib/datas";
import {
  listarLancamentosDosMeses,
  listarOrigensDosLancamentos,
  listarTags,
} from "@/lib/lancamentos/queries";
import { listarPossiveisDuplicados } from "@/lib/lancamentos/duplicados";
import { metasDosMeses } from "@/lib/planejamento/queries";
import type { VisaoMes } from "@/lib/lancamentos/tipos";
import { lerFiltros, paraURLSearchParams } from "@/lib/lancamentos/url";
import { requireUser } from "@/lib/session";

export default function LancamentosPage({
  searchParams,
}: PageProps<"/lancamentos">) {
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

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/lancamentos">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const meses = lerMeses(sp.meses, sp.mes);
  const chaves = meses.map(chaveMes);
  const visao: VisaoMes = sp.visao === "data" ? "data" : "competencia";
  const [lancamentos, categorias, tags, duplicados, metas, origens] =
    await Promise.all([
      listarLancamentosDosMeses(user.id, meses, visao),
      listarCategorias(user.id),
      listarTags(user.id),
      listarPossiveisDuplicados(user.id, meses),
      metasDosMeses(user.id, meses),
      listarOrigensDosLancamentos(user.id),
    ]);
  // Novo lançamento: hoje se o mês atual estiver na seleção, senão o dia 1º do último mês exibido.
  const hoje = hojeISO();
  const dataPadrao = chaves.includes(hoje.slice(0, 7))
    ? hoje
    : `${chaves.at(-1)}-01`;
  const varios = chaves.length > 1;

  return (
    <>
      <PageHeader titulo="Lançamentos">
        <VisaoNav chaves={chaves} visao={visao} />
        <SeletorMeses selecionados={chaves} visao={visao} />
        <ConciliarDespezzas modo="lancamentos" />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <DuplicadosAviso grupos={duplicados} />
        <LancamentosView
          key={`${chaves.join(",")}|${visao}`}
          visao={visao}
          varios={varios}
          lancamentos={lancamentos}
          categorias={categorias}
          metas={metas}
          tagsExistentes={tags}
          origens={origens}
          dataPadrao={dataPadrao}
          filtros={lerFiltros(paraURLSearchParams(sp))}
        />
      </main>
    </>
  );
}
