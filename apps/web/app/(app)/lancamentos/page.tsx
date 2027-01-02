import { Suspense } from "react";
import { DuplicadosAviso } from "@/components/lancamentos/duplicados-aviso";
import { LancamentosView } from "@/components/lancamentos/lancamentos-view";
import { ConciliarDespezzas } from "@/components/importacao/conciliar-despezzas";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { SeletorMeses } from "@/components/lancamentos/seletor-meses";
import { VisaoNav } from "@/components/lancamentos/visao-nav";
import { FaturaFiltrada } from "@/components/lancamentos/fatura-filtrada";
import { listarCategorias } from "@financas/core/categorias/queries";
import { comprasNoApp } from "@financas/core/faturas/compras";
import { chaveMes, hojeISO, lerMeses } from "@financas/core/datas";
import {
  listarLancamentosDosMeses,
  listarOrigensDosLancamentos,
  listarTags,
} from "@financas/core/lancamentos/queries";
import { listarPossiveisDuplicados } from "@financas/core/lancamentos/duplicados";
import { metasDosMeses } from "@financas/core/planejamento/queries";
import type { VisaoMes } from "@financas/core/lancamentos/tipos";
import { lerFiltros, paraURLSearchParams } from "@financas/core/lancamentos/url";
import { requireUser } from "@/lib/session";

export default function LancamentosPage({
  searchParams,
}: PageProps<"/lancamentos">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Lançamentos" />
          <EsqueletoPagina
            cards={4}
            linhas={12}
            rotulo="Carregando os lançamentos"
          />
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
  const filtros = lerFiltros(paraURLSearchParams(sp));
  // Filtro por fatura do cartão: as compras dela, de qualquer mês, no lugar dos meses.
  const { fatura, conta } = filtros;
  const [daFatura, doMes, categorias, tags, duplicados, metas, origens] =
    await Promise.all([
      fatura ? comprasNoApp(user.id, conta, fatura) : null,
      fatura ? [] : listarLancamentosDosMeses(user.id, meses, visao),
      listarCategorias(user.id),
      listarTags(user.id),
      fatura ? [] : listarPossiveisDuplicados(user.id, meses),
      metasDosMeses(user.id, meses),
      listarOrigensDosLancamentos(user.id),
    ]);
  const lancamentos = daFatura ?? doMes;
  // Novo lançamento: hoje se o mês atual estiver na seleção, senão o dia 1º do último mês exibido.
  const hoje = hojeISO();
  const dataPadrao = chaves.includes(hoje.slice(0, 7))
    ? hoje
    : `${chaves.at(-1)}-01`;
  const varios = chaves.length > 1;

  return (
    <>
      <PageHeader
        atualizar
        titulo="Lançamentos"
        inicio={
          <>
            <SeletorMeses selecionados={chaves} visao={visao} />
            <VisaoNav chaves={chaves} visao={visao} />
          </>
        }
      >
        <ConciliarDespezzas modo="lancamentos" compacto />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <DuplicadosAviso grupos={duplicados} />
        {daFatura && (
          <FaturaFiltrada
            cartaoId={conta}
            cartao={origens.find((o) => o.id === conta)?.nome ?? "Cartão"}
            fatura={fatura}
            compras={daFatura.length}
            valor={daFatura
              .filter((l) => !l.semEfeito)
              .reduce((s, l) => s + l.naFatura.valor, 0)}
          />
        )}
        <LancamentosView
          key={`${chaves.join(",")}|${visao}|${fatura}`}
          visao={visao}
          varios={varios}
          lancamentos={lancamentos}
          categorias={categorias}
          metas={metas}
          tagsExistentes={tags}
          origens={origens}
          dataPadrao={dataPadrao}
          filtros={filtros}
          hoje={hoje}
        />
      </main>
    </>
  );
}
