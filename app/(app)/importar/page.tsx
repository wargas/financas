import { Suspense } from "react";
import Link from "next/link";
import { ImportarView } from "@/components/importacao/importar-view";
import { PageHeader } from "@/components/page-header";
import { PeriodoNav } from "@/components/periodo-nav";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { listarCategorias } from "@/lib/categorias/queries";
import { diaValido, formatarData, hojeISO, lerDia, nomeDia, somarDiasISO } from "@/lib/datas";
import { mensagemErroDespezzas } from "@/lib/despezzas";
import { itensParaImportar } from "@/lib/importacao/despezzas";
import type { ConsultaImportacao } from "@/lib/importacao/tipos";
import { requireUser } from "@/lib/session";

export default function ImportarPage({ searchParams }: PageProps<"/importar">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Importar do Despezzas" />
          <p className="p-6 text-muted-foreground">Consultando o Despezzas…</p>
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/**
 * `?dia=` importa um dia; `?busca=&de=&ate=` importa o que tiver o trecho no
 * título/descrição dentro do período (padrão: o ano corrente).
 */
function lerConsulta(sp: Record<string, string | string[] | undefined>): ConsultaImportacao {
  const busca = texto(sp.busca);
  if (!busca) {
    const dia = lerDia(sp.dia);
    return { de: dia, ate: dia, busca: null };
  }
  const ano = hojeISO().slice(0, 4);
  const de = diaValido(sp.de) ?? `${ano}-01-01`;
  const ate = diaValido(sp.ate) ?? `${ano}-12-31`;
  return de <= ate ? { de, ate, busca } : { de: ate, ate: de, busca };
}

async function Conteudo({ searchParams }: Pick<PageProps<"/importar">, "searchParams">) {
  const user = await requireUser();
  const consulta = lerConsulta(await searchParams);
  const dia = consulta.de;
  const ano = hojeISO().slice(0, 4);
  const categorias = await listarCategorias(user.id);

  let itens = null;
  let erro: string | null = null;
  try {
    itens = await itensParaImportar(user.id, consulta, categorias);
  } catch (e) {
    console.error(e);
    erro = mensagemErroDespezzas(e);
  }

  return (
    <>
      <PageHeader titulo="Importar do Despezzas">
        {consulta.busca ? (
          <span className="text-sm text-muted-foreground">
            {formatarData(consulta.de)} a {formatarData(consulta.ate)}
          </span>
        ) : (
          <>
            <form action="/importar" className="hidden items-center gap-1 sm:flex">
              <Input type="date" name="dia" defaultValue={dia} className="h-7 w-36" aria-label="Dia" />
              <Button type="submit" size="sm" variant="outline">
                Ir
              </Button>
            </form>
            <PeriodoNav
              rotulo={nomeDia(dia)}
              anterior={`/importar?dia=${somarDiasISO(dia, -1)}`}
              proximo={`/importar?dia=${somarDiasISO(dia, 1)}`}
            />
          </>
        )}
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <form action="/importar" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Trecho da descrição
            <Input
              name="busca"
              required
              defaultValue={consulta.busca ?? ""}
              placeholder="Ex.: mercado, Netflix…"
              className="h-8 w-60"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            De
            <Input
              type="date"
              name="de"
              defaultValue={consulta.busca ? consulta.de : `${ano}-01-01`}
              className="h-8 w-36"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Até
            <Input
              type="date"
              name="ate"
              defaultValue={consulta.busca ? consulta.ate : `${ano}-12-31`}
              className="h-8 w-36"
            />
          </label>
          <Button type="submit" size="sm">
            Buscar
          </Button>
          {consulta.busca && (
            <Button size="sm" variant="ghost" render={<Link href="/importar" />} nativeButton={false}>
              Voltar para importação por dia
            </Button>
          )}
        </form>
        {categorias.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Cadastre suas categorias primeiro</CardTitle>
              <CardDescription>
                Cada lançamento importado precisa de uma categoria do app.{" "}
                <Link href="/categorias" className="underline underline-offset-2">
                  Ir para Categorias
                </Link>
              </CardDescription>
            </CardHeader>
          </Card>
        ) : erro || !itens ? (
          <Card>
            <CardHeader>
              <CardTitle>Não foi possível consultar o Despezzas</CardTitle>
              <CardDescription>{erro}</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <ImportarView
            key={`${consulta.de}|${consulta.ate}|${consulta.busca ?? ""}`}
            consulta={consulta}
            itens={itens}
            categorias={categorias}
          />
        )}
      </main>
    </>
  );
}
