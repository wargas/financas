import { Suspense } from "react";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { NavegacaoAno } from "@/components/relatorio/navegacao-ano";
import { RelatorioView, type AbaRelatorio } from "@/components/relatorio/relatorio-view";
import { hojeISO } from "@financas/core/datas";
import { lancamentosCartao, relatorioMetas } from "@financas/core/relatorio/queries";
import { requireUser } from "@/lib/session";

export default function RelatorioPage({ searchParams }: PageProps<"/relatorio">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Relatórios" />
          <EsqueletoPagina barra cards={4} grafico rotulo="Carregando os relatórios" />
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
  const abaInicial: AbaRelatorio =
    sp.aba === "grafico" || sp.aba === "categorias" || sp.aba === "cartao" ? sp.aba : "tabela";
  const ano = Number.isInteger(param) && param >= 2000 && param <= 2100 ? param : Number(hojeISO().slice(0, 4));
  const [dados, cartao] = await Promise.all([relatorioMetas(user.id, ano), lancamentosCartao(user.id, ano)]);

  return (
    <>
      <PageHeader atualizar titulo="Relatórios">
        <NavegacaoAno ano={ano} />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <RelatorioView key={ano} dados={dados} cartao={cartao} abaInicial={abaInicial} />
      </main>
    </>
  );
}
