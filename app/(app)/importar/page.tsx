import { Suspense } from "react";
import Link from "next/link";
import { ImportarView } from "@/components/importacao/importar-view";
import { PageHeader } from "@/components/page-header";
import { FiltrosImportacao } from "@/components/importacao/filtros-importacao";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { listarCategorias } from "@/lib/categorias/queries";
import { formatarData, nomeDia } from "@/lib/datas";
import {
  listarOrigens,
  mensagemErroDespezzas,
  SemCredenciaisDespezzas,
} from "@/lib/despezzas";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { itensParaImportar } from "@/lib/importacao/despezzas";
import { lerConsulta } from "@/lib/importacao/consulta";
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

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/importar">, "searchParams">) {
  const user = await requireUser();
  const consulta = lerConsulta(await searchParams);
  const categorias = await listarCategorias(user.id);

  let itens = null;
  let erro: string | null = null;
  let semCredenciais = false;
  const [resultado, origens] = await Promise.allSettled([
    itensParaImportar(user.id, consulta, categorias),
    listarOrigens(user.id),
  ]);
  if (resultado.status === "fulfilled") itens = resultado.value;
  else {
    semCredenciais = resultado.reason instanceof SemCredenciaisDespezzas;
    if (!semCredenciais) console.error(resultado.reason);
    erro = mensagemErroDespezzas(resultado.reason);
  }

  return (
    <>
      <PageHeader titulo="Importar do Despezzas">
        <span className="text-sm text-muted-foreground">
          {consulta.de === consulta.ate
            ? nomeDia(consulta.de)
            : `${formatarData(consulta.de)} a ${formatarData(consulta.ate)}`}
        </span>
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {/* Chave por consulta: os filtros e a lista recomeçam a cada nova busca. */}
        <FiltrosImportacao
          key={`filtros|${JSON.stringify(consulta)}`}
          consulta={consulta}
          origens={origens.status === "fulfilled" ? origens.value : null}
        >
          {categorias.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Cadastre suas categorias primeiro</CardTitle>
                <CardDescription>
                  Cada lançamento importado precisa de uma categoria do app.{" "}
                  <Link
                    href="/categorias"
                    className="underline underline-offset-2"
                  >
                    Ir para Categorias
                  </Link>
                </CardDescription>
              </CardHeader>
            </Card>
          ) : semCredenciais ? (
            <AvisoSemCredenciais />
          ) : erro || !itens ? (
            <Card>
              <CardHeader>
                <CardTitle>Não foi possível consultar o Despezzas</CardTitle>
                <CardDescription>{erro}</CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <ImportarView
              key={`lista|${JSON.stringify(consulta)}`}
              consulta={consulta}
              itens={itens}
              categorias={categorias}
            />
          )}
        </FiltrosImportacao>
      </main>
    </>
  );
}
