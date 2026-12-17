import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Landmark, RefreshCw } from "lucide-react";
import { BotaoAtualizarFaturas } from "@/components/faturas/botao-atualizar-faturas";
import { AtualizarFatura } from "@/components/faturas/atualizar-fatura";
import { ExportarFatura } from "@/components/faturas/exportar-fatura";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { haQuanto } from "@/lib/contas";
import { hojeISO } from "@/lib/datas";
import { faturasNoCaixa } from "@/lib/faturas/caixa";
import {
  faturasDoAno,
  type CartaoFatura,
  type Fatura,
  type FaturasDoAno,
  type StatusFatura,
} from "@/lib/faturas/despezzas";
import { MENSAGEM_SEM_CREDENCIAIS } from "@/lib/despezzas";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { formatarBRL } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TITULO = "Faturas";

const STATUS: Record<StatusFatura, { rotulo: string; classe: string }> = {
  PAID: { rotulo: "Paga", classe: "text-muted-foreground" },
  OPEN: { rotulo: "Aberta", classe: "text-amber-700 dark:text-amber-400" },
  CLOSED: { rotulo: "Fechada", classe: "text-sky-700 dark:text-sky-400" },
  LATE: { rotulo: "Atrasada", classe: "text-destructive" },
  FUTURE: { rotulo: "Futura", classe: "text-muted-foreground" },
};
/** Status em que ainda há valor a pagar. */
const A_PAGAR: StatusFatura[] = ["OPEN", "CLOSED", "LATE"];

const nomeDoMes = (mes: string) => {
  const nome = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${mes}-01T00:00:00Z`));
  return nome[0].toUpperCase() + nome.slice(1);
};
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function FaturasPage({ searchParams }: PageProps<"/faturas">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <p className="p-6 text-muted-foreground">
            Consultando as faturas no Despezzas…
          </p>
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

function lerAno(valor: unknown, atual: number) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 2000 && n <= atual + 2 ? n : atual;
}

/** Faturas do ano (do que está guardado) e o instante da consulta, base do "há quanto tempo". */
async function consultar(userId: string, ano: number) {
  const [dados, noCaixa] = await Promise.all([
    faturasDoAno(userId, ano),
    faturasNoCaixa(userId, ano),
  ]);
  return { dados, noCaixa, agora: Date.now() };
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/faturas">, "searchParams">) {
  const user = await requireUser();
  const hoje = hojeISO();
  const atual = Number(hoje.slice(0, 4));
  const ano = lerAno((await searchParams).ano, atual);
  const { dados, noCaixa, agora } = await consultar(user.id, ano);

  return (
    <>
      <PageHeader titulo={TITULO}>
        <nav className="flex items-center gap-1" aria-label="Ano">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Ano anterior"
            disabled={ano <= 2000}
            nativeButton={false}
            render={<Link href={`/faturas?ano=${ano - 1}`} />}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-12 text-center text-sm font-medium tabular-nums">
            {ano}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Próximo ano"
            disabled={ano >= atual + 2}
            nativeButton={false}
            render={<Link href={`/faturas?ano=${ano + 1}`} />}
          >
            <ChevronRight />
          </Button>
        </nav>
        <BotaoAtualizarFaturas ano={ano} />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {dados.erro === MENSAGEM_SEM_CREDENCIAIS && !dados.cartoes.length ? (
          <AvisoSemCredenciais />
        ) : dados.erro && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {dados.cartoes.length
              ? `Algumas faturas não puderam ser consultadas: ${dados.erro}`
              : `Não foi possível consultar os cartões no Despezzas: ${dados.erro}`}
          </p>
        )}
        {dados.atualizadoEm && (
          <p className="-mb-1 text-xs text-muted-foreground">
            Dados do Despezzas guardados{" "}
            {haQuanto(dados.atualizadoEm, agora).replace(
              /^agora$/,
              "agora há pouco",
            )}
            . Use <strong className="font-medium">Atualizar</strong> para
            consultar de novo.
          </p>
        )}
        {dados.cartoes.length > 0 && (
          <Faturas
            dados={dados}
            noCaixa={noCaixa}
            ano={ano}
            mesAtual={hoje.slice(0, 7)}
          />
        )}
      </main>
    </>
  );
}

function Faturas({
  dados,
  noCaixa,
  ano,
  mesAtual,
}: {
  dados: FaturasDoAno;
  /** Valor no fluxo de caixa de cada fatura já lançada, por "<cartão>:<mês>". */
  noCaixa: Record<string, number>;
  ano: number;
  mesAtual: string;
}) {
  const { cartoes, meses } = dados;
  const totalDoMes = (faturas: Record<string, Fatura | null>) =>
    Object.values(faturas).reduce((s, f) => s + (f?.valor ?? 0), 0);
  const totais = meses.map((m) => totalDoMes(m.faturas));
  const totalAno = totais.reduce((s, v) => s + v, 0);
  const mesesComFatura = totais.filter((v) => v > 0).length;
  const todas = meses.flatMap((m) =>
    Object.values(m.faturas).flatMap((f) => (f ? [f] : [])),
  );
  const aPagar = todas
    .filter((f) => A_PAGAR.includes(f.status))
    .reduce((s, f) => s + f.saldo, 0);
  const totalCartao = (id: string) =>
    meses.reduce((s, m) => s + (m.faturas[id]?.valor ?? 0), 0);

  return (
    <>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
        {[
          [
            "Total no ano",
            totalAno,
            `${cartoes.length} ${cartoes.length === 1 ? "cartão" : "cartões"}`,
          ],
          [
            "Média por mês",
            mesesComFatura ? totalAno / mesesComFatura : 0,
            `${mesesComFatura} ${mesesComFatura === 1 ? "mês" : "meses"} com fatura`,
          ],
          ["A pagar", aPagar, "faturas abertas, fechadas ou atrasadas"],
        ].map(([rotulo, valor, dica], i) => (
          <div
            key={rotulo as string}
            className={cn(
              "rounded-xl border p-3",
              i === 2 && "max-md:col-span-2",
            )}
          >
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-base font-semibold tabular-nums md:text-lg">
              {formatarBRL(valor as number)}
            </dd>
            <dd className="text-xs text-muted-foreground">{dica}</dd>
          </div>
        ))}
      </dl>

      {/* Desktop: meses nas linhas, cartões nas colunas. */}
      <div className="overflow-x-auto rounded-xl border max-md:hidden">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Valor das faturas de {ano} por mês de vencimento e cartão
          </caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th
                scope="col"
                className="sticky left-0 bg-muted px-3 py-2 font-medium"
              >
                Vencimento
              </th>
              {cartoes.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  className="px-3 py-2 text-right font-medium"
                >
                  <span className="block">{c.nome}</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {c.banco ?? "Manual"} · fecha dia {c.diaFechamento}
                  </span>
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {meses.map((m, i) => {
              const atual = m.mes === mesAtual;
              return (
                <tr
                  key={m.mes}
                  aria-current={atual ? "date" : undefined}
                  className={cn("border-t", atual && "bg-primary/5")}
                >
                  <th
                    scope="row"
                    className={cn(
                      "sticky left-0 bg-background px-3 py-2 text-left font-medium",
                      atual && "bg-primary/5",
                    )}
                  >
                    {nomeDoMes(m.mes)}
                    {atual && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        (atual)
                      </span>
                    )}
                  </th>
                  {cartoes.map((c) => (
                    <td
                      key={c.id}
                      className="group px-3 py-2 text-right align-top"
                    >
                      <CelulaFatura
                        fatura={m.faturas[c.id]}
                        cartao={c}
                        mes={m.mes}
                        noCaixa={noCaixa}
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right align-top font-semibold tabular-nums">
                    {totais[i] ? (
                      formatarBRL(totais[i])
                    ) : (
                      <span className="font-normal text-muted-foreground">
                        —
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t bg-muted/50 font-semibold">
            <tr>
              <th
                scope="row"
                className="sticky left-0 bg-muted px-3 py-2 text-left"
              >
                Total {ano}
              </th>
              {cartoes.map((c) => (
                <td key={c.id} className="px-3 py-2 text-right tabular-nums">
                  {formatarBRL(totalCartao(c.id))}
                </td>
              ))}
              <td className="px-3 py-2 text-right tabular-nums">
                {formatarBRL(totalAno)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="max-md:hidden">Passe o mouse sobre uma fatura: </span>
        <RefreshCw
          className="mx-0.5 inline size-3.5 align-[-2px]"
          aria-hidden
        />{" "}
        consulta de novo só aquela fatura no Despezzas;{" "}
        <Landmark className="mx-0.5 inline size-3.5 align-[-2px]" aria-hidden />{" "}
        lança no fluxo de caixa (ou atualiza o valor, se o pagamento já estiver
        lá).{" "}
        <span className="text-emerald-700 dark:text-emerald-400">Verde</span>:
        já está no caixa;{" "}
        <span className="text-amber-700 dark:text-amber-400">âmbar</span>: está
        com outro valor.
      </p>

      {/* Celular: um cartão por mês. */}
      <div className="flex flex-col gap-2 md:hidden">
        {meses.map((m, i) => (
          <Card
            key={m.mes}
            size="sm"
            className={cn(m.mes === mesAtual && "ring-primary/40")}
          >
            <CardHeader>
              <CardTitle className="flex items-baseline justify-between gap-2">
                <span>
                  {nomeDoMes(m.mes)}
                  {m.mes === mesAtual && (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      (atual)
                    </span>
                  )}
                </span>
                <span className="tabular-nums">
                  {totais[i] ? formatarBRL(totais[i]) : "—"}
                </span>
              </CardTitle>
              {!totais[i] && (
                <CardDescription>Sem faturas neste mês.</CardDescription>
              )}
            </CardHeader>
            {totais[i] > 0 && (
              <CardContent>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {cartoes.map((c) => {
                    const f = m.faturas[c.id];
                    if (!f || !f.valor) return null;
                    return (
                      <li
                        key={c.id}
                        className="flex items-baseline justify-between gap-2"
                      >
                        <span className="min-w-0 truncate">{c.nome}</span>
                        <CelulaFatura
                          fatura={f}
                          cartao={c}
                          mes={m.mes}
                          noCaixa={noCaixa}
                        />
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}

function CelulaFatura({
  fatura,
  cartao,
  mes,
  noCaixa,
}: {
  fatura: Fatura | null | undefined;
  cartao: CartaoFatura;
  mes: string;
  noCaixa: Record<string, number>;
}) {
  const atualizar = (
    <AtualizarFatura cartaoId={cartao.id} mes={mes} cartao={cartao.nome} />
  );
  if (!fatura || !fatura.valor)
    return (
      <span className="inline-flex items-start gap-1 text-muted-foreground">
        {/* Antes da primeira importação do cartão não há fatura a consultar. */}
        {mes >= cartao.desde && atualizar}
        <span className="leading-6">—</span>
      </span>
    );
  const status = STATUS[fatura.status] ?? {
    rotulo: fatura.status,
    classe: "text-muted-foreground",
  };
  const detalhe =
    `Vence em ${diaMes(fatura.vencimento)}, fecha em ${diaMes(fatura.fechamento)}` +
    (fatura.pago ? ` · pago ${formatarBRL(fatura.pago)}` : "") +
    (fatura.saldo && fatura.status !== "PAID"
      ? ` · falta ${formatarBRL(fatura.saldo)}`
      : "");
  return (
    <span className="inline-flex items-start gap-1">
      {atualizar}
      <ExportarFatura
        cartaoId={cartao.id}
        mes={mes}
        cartao={cartao.nome}
        valor={fatura.valor}
        noCaixa={noCaixa[`${cartao.id}:${mes}`]}
      />
      <span className="inline-flex flex-col items-end" title={detalhe}>
        <span className="tabular-nums">{formatarBRL(fatura.valor)}</span>
        <span className={cn("text-xs whitespace-nowrap", status.classe)}>
          {status.rotulo}
          {fatura.status !== "PAID" &&
            fatura.status !== "FUTURE" &&
            ` · ${diaMes(fatura.vencimento)}`}
        </span>
      </span>
    </span>
  );
}
