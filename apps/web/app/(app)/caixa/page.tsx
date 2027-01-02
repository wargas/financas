import { Suspense } from "react";
import { CaixaView } from "@/components/caixa/caixa-view";
import { FiltroPeriodo } from "@/components/caixa/filtro-periodo";
import { ConciliarDespezzas } from "@/components/importacao/conciliar-despezzas";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import {
  emMesesInteiros,
  lerConta,
  lerFiltroPor,
  lerPeriodo,
} from "@financas/core/caixa/periodo";
import { contasDaTelaDoCaixa } from "@financas/core/caixa/contas";
import {
  caixaDoPeriodo,
  caixaMinimoFuturo,
  movimentosDoMes,
  saldoNoDia,
} from "@financas/core/caixa/queries";
import { deslocarMes, hojeISO, lerMes } from "@financas/core/datas";
import { requireUser } from "@/lib/session";

export default function CaixaPage({ searchParams }: PageProps<"/caixa">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Fluxo de caixa" />
          <EsqueletoPagina
            cards={4}
            linhas={10}
            rotulo="Carregando o fluxo de caixa"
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
}: Pick<PageProps<"/caixa">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const por = lerFiltroPor(sp);
  const conta = lerConta(sp);
  // Por competência o período vira meses inteiros (é o mês que conta).
  const periodo =
    por === "competencia" ? emMesesInteiros(lerPeriodo(sp)) : lerPeriodo(sp);
  const hoje = hojeISO();
  const [caixa, saldoHoje, { contas, removidas }] = await Promise.all([
    caixaDoPeriodo(user.id, periodo, por, conta),
    saldoNoDia(user.id, hoje, conta),
    contasDaTelaDoCaixa(user.id),
  ]);
  // Copiar do mês anterior só faz sentido vendo um mês inteiro.
  const [anteriores, minimo] = await Promise.all([
    caixa.mes
      ? movimentosDoMes(
          user.id,
          deslocarMes(lerMes(caixa.mes), -1),
          por,
          conta,
        )
      : [],
    caixaMinimoFuturo(user.id, hoje, saldoHoje, conta),
  ]);
  // Nova movimentação: hoje se estiver no período, senão o primeiro dia dele.
  const dataPadrao =
    hoje >= periodo.de && hoje <= periodo.ate ? hoje : periodo.de;

  return (
    <>
      <PageHeader
        atualizar
        titulo="Fluxo de caixa"
        inicio={
          <FiltroPeriodo
            parte="periodo"
            periodo={periodo}
            por={por}
            conta={conta}
            contas={[...contas, ...removidas]}
          />
        }
      >
        <FiltroPeriodo
          parte="conta"
          periodo={periodo}
          por={por}
          conta={conta}
          contas={[...contas, ...removidas]}
        />
        <ConciliarDespezzas modo="caixa" compacto />
      </PageHeader>
      <main className="flex flex-1 flex-col p-4 md:p-6">
        {/* Recomeça o formulário a cada período. */}
        <CaixaView
          key={`${caixa.de}_${caixa.ate}_${por}_${conta ?? ""}`}
          caixa={caixa}
          contas={contas}
          removidas={removidas}
          anteriores={anteriores}
          dataPadrao={dataPadrao}
          hoje={{ data: hoje, saldo: saldoHoje }}
          minimo={minimo}
        />
      </main>
    </>
  );
}
