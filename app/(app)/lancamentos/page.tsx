import { Suspense } from "react";
import Link from "next/link";
import { DuplicadosAviso } from "@/components/lancamentos/duplicados-aviso";
import { LancamentosView } from "@/components/lancamentos/lancamentos-view";
import { PageHeader } from "@/components/page-header";
import { SeletorMeses } from "@/components/lancamentos/seletor-meses";
import { listarCategorias } from "@/lib/categorias/queries";
import { chaveMes, hojeISO, lerMeses } from "@/lib/datas";
import {
  listarLancamentosDosMeses,
  listarTags,
} from "@/lib/lancamentos/queries";
import { listarPossiveisDuplicados } from "@/lib/lancamentos/duplicados";
import type { VisaoMes } from "@/lib/lancamentos/tipos";
import { urlLancamentos } from "@/lib/lancamentos/url";
import { cn } from "@/lib/utils";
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
  const [lancamentos, categorias, tags, duplicados] = await Promise.all([
    listarLancamentosDosMeses(user.id, meses, visao),
    listarCategorias(user.id),
    listarTags(user.id),
    listarPossiveisDuplicados(user.id, meses),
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
        <nav
          className="inline-flex rounded-lg bg-muted p-0.5"
          aria-label="Agrupar por"
        >
          {(
            [
              [
                "competencia",
                "Competência",
                `Lançamentos que pertencem ${varios ? "a estes meses" : "a este mês"} no planejamento`,
              ],
              [
                "data",
                "Data",
                `Lançamentos com data ${varios ? "nestes meses" : "neste mês"}`,
              ],
            ] as const
          ).map(([v, nome, dica]) => (
            <Link
              key={v}
              href={urlLancamentos(chaves, v)}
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
        <SeletorMeses selecionados={chaves} visao={visao} />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <DuplicadosAviso grupos={duplicados} />
        <LancamentosView
          key={`${chaves.join(",")}|${visao}`}
          visao={visao}
          varios={varios}
          lancamentos={lancamentos}
          categorias={categorias}
          tagsExistentes={tags}
          dataPadrao={dataPadrao}
        />
      </main>
    </>
  );
}
