import { Suspense } from "react";
import Link from "next/link";
import { Landmark, ReceiptText, RefreshCw } from "lucide-react";
import { BotaoAtualizarFaturas } from "@/components/faturas/botao-atualizar-faturas";
import {
  AbasFaturas,
  type AbaFaturas,
} from "@/components/faturas/abas-faturas";
import { FaturasGrafico } from "@/components/faturas/faturas-chart";
import { FaturasPorMes } from "@/components/faturas/faturas-por-mes";
import { NavegacaoAnoFaturas } from "@/components/faturas/navegacao-ano";
import { AtualizarFatura } from "@/components/faturas/atualizar-fatura";
import { ExportarFatura } from "@/components/faturas/exportar-fatura";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { haQuanto } from "@/lib/contas";
import { hojeISO } from "@/lib/datas";
import { faturasNoCaixa } from "@/lib/faturas/caixa";
import { totaisNoApp } from "@/lib/faturas/compras";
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
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

const TITULO = "Cartões";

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

/** Mês ("01".."12") pedido na URL, ou null. */
function lerMes(valor: unknown) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 12
    ? String(n).padStart(2, "0")
    : null;
}

/** Faturas do ano (do que está guardado) e o instante da consulta, base do "há quanto tempo". */
async function consultar(userId: string, ano: number) {
  const meses = Array.from(
    { length: 12 },
    (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`,
  );
  const [dados, noCaixa, noApp] = await Promise.all([
    faturasDoAno(userId, ano),
    faturasNoCaixa(userId, ano),
    totaisNoApp(userId, meses),
  ]);
  return { dados, noCaixa, noApp, agora: Date.now() };
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/faturas">, "searchParams">) {
  const user = await requireUser();
  const hoje = hojeISO();
  const atual = Number(hoje.slice(0, 4));
  const sp = await searchParams;
  const ano = lerAno(sp.ano, atual);
  const abaInicial: AbaFaturas =
    sp.aba === "faturas" || sp.aba === "grafico" ? sp.aba : "cartoes";
  const { dados, noCaixa, noApp, agora } = await consultar(user.id, ano);

  return (
    <>
      <PageHeader titulo={TITULO}>
        <NavegacaoAnoFaturas ano={ano} maximo={atual + 2} />
        <BotaoAtualizarFaturas ano={ano} />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {dados.erro === MENSAGEM_SEM_CREDENCIAIS && !dados.cartoes.length ? (
          <AvisoSemCredenciais />
        ) : (
          dados.erro && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {dados.cartoes.length
                ? `Algumas faturas não puderam ser consultadas: ${dados.erro}`
                : `Não foi possível consultar os cartões no Despezzas: ${dados.erro}`}
            </p>
          )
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
            noApp={noApp}
            ano={ano}
            mesAtual={hoje.slice(0, 7)}
            mesPedido={lerMes(sp.mes)}
            abaInicial={abaInicial}
          />
        )}
      </main>
    </>
  );
}

type TotaisNoApp = Awaited<ReturnType<typeof totaisNoApp>>;

function Faturas({
  dados,
  noCaixa,
  noApp,
  ano,
  mesAtual,
  mesPedido,
  abaInicial,
}: {
  dados: FaturasDoAno;
  /** Valor no fluxo de caixa de cada fatura já lançada, por "<cartão>:<mês>". */
  noCaixa: Record<string, number>;
  /** Soma das compras de cada fatura no app, por "<cartão>:<mês>". */
  noApp: TotaisNoApp;
  ano: number;
  mesAtual: string;
  /** Mês ("01".."12") escolhido na aba Faturas, vindo da URL. */
  mesPedido: string | null;
  abaInicial: AbaFaturas;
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
  // Soma dos limites (cartões sem limite ou sem o dado, como em dados guardados antigos, ficam fora).
  const comLimite = cartoes.filter((c) => !c.ilimitado && c.limite);
  const limiteTotal = comLimite.reduce((s, c) => s + (c.limite ?? 0), 0);
  const disponivelTotal = comLimite.reduce(
    (s, c) => s + (c.disponivel ?? 0),
    0,
  );
  // Valor de cada cartão nos 12 meses (null = sem fatura), para os gráficos.
  const series = cartoes.map((c) => ({
    id: c.id,
    nome: c.nome,
    valores: meses.map((m) => m.faturas[c.id]?.valor || null),
  }));
  // Mês aberto na aba Faturas: o da URL; senão o atual, se for deste ano; senão o último
  // mês com fatura de um ano passado ou o primeiro de um ano futuro.
  const comFatura = meses.filter((_, i) => totais[i] > 0).map((m) => m.mes);
  const mesInicial = mesPedido
    ? `${ano}-${mesPedido}`
    : meses.some((m) => m.mes === mesAtual)
      ? mesAtual
      : ((`${ano}` < mesAtual ? comFatura.at(-1) : comFatura[0]) ??
        `${ano}-01`);

  return (
    <>
      <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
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
          [
            "Limite total",
            comLimite.length ? limiteTotal : null,
            comLimite.length
              ? `${formatarBRL(disponivelTotal)} disponível`
              : "use Atualizar para buscar os limites",
          ],
        ].map(([rotulo, valor, dica]) => (
          <div key={rotulo as string} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-base font-semibold tabular-nums md:text-lg">
              {valor == null ? "—" : formatarBRL(valor as number)}
            </dd>
            <dd className="text-xs text-muted-foreground">{dica}</dd>
          </div>
        ))}
      </dl>

      <AbasFaturas
        abaInicial={abaInicial}
        grafico={<FaturasGrafico series={series} ano={ano} />}
        cartoes={
          <ListaCartoes
            cartoes={cartoes}
            meses={meses}
            ano={ano}
            mesAtual={mesAtual}
          />
        }
        faturas={
          <>
            <FaturasPorMes
              mesInicial={mesInicial}
              mesAtual={mesAtual}
              meses={meses.map((m, i) => ({
                mes: m.mes,
                total: totais[i],
                conteudo: (
                  <FaturasDoMes
                    cartoes={cartoes}
                    mes={m.mes}
                    faturas={m.faturas}
                    total={totais[i]}
                    noCaixa={noCaixa}
                    noApp={noApp}
                  />
                ),
              }))}
            />
            <p className="text-xs text-muted-foreground">
              <RefreshCw
                className="mx-0.5 inline size-3.5 align-[-2px]"
                aria-hidden
              />{" "}
              consulta de novo só aquela fatura no Despezzas;{" "}
              <ReceiptText
                className="mx-0.5 inline size-3.5 align-[-2px]"
                aria-hidden
              />{" "}
              detalha a fatura, com as compras no app e no Despezzas;{" "}
              <Landmark
                className="mx-0.5 inline size-3.5 align-[-2px]"
                aria-hidden
              />{" "}
              lança no fluxo de caixa (ou atualiza o valor, se o pagamento já
              estiver lá).{" "}
              <span className="text-emerald-700 dark:text-emerald-400">
                Verde
              </span>
              : já está no caixa;{" "}
              <span className="text-amber-700 dark:text-amber-400">âmbar</span>:
              está com outro valor. Embaixo do valor, a soma das compras no app
              quando ela não bate com a do banco.
            </p>
          </>
        }
      />
    </>
  );
}

/** Faturas de um mês de vencimento, uma linha por cartão. */
function FaturasDoMes({
  cartoes,
  mes,
  faturas,
  total,
  noCaixa,
  noApp,
}: {
  cartoes: CartaoFatura[];
  mes: string;
  faturas: Record<string, Fatura | null>;
  total: number;
  noCaixa: Record<string, number>;
  noApp: TotaisNoApp;
}) {
  const titulo = `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`;
  return (
    <Card className="py-0">
      <Table>
        <caption className="sr-only">
          Faturas com vencimento em {titulo}
        </caption>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Cartão</TableHead>
            <TableHead className="max-md:hidden">Fechamento</TableHead>
            <TableHead className="max-md:hidden">Vencimento</TableHead>
            <TableHead className="max-sm:hidden">Status</TableHead>
            <TableHead className="text-right">Fatura</TableHead>
            <TableHead className="w-0 pr-4">
              <span className="sr-only">Ações</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cartoes.map((c) => {
            const f = faturas[c.id];
            return (
              <TableRow key={c.id}>
                <TableCell className="pl-4 max-md:whitespace-normal">
                  <p className="font-medium">{c.nome}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.banco ?? "Manual"}
                    <span className="md:hidden">
                      {" "}
                      ·{" "}
                      {f
                        ? `fecha ${diaMes(f.fechamento)}, vence ${diaMes(f.vencimento)}`
                        : `fecha dia ${c.diaFechamento}, vence dia ${c.diaVencimento}`}
                    </span>
                  </p>
                </TableCell>
                <TableCell className="tabular-nums max-md:hidden">
                  {f ? (
                    diaMes(f.fechamento)
                  ) : (
                    <span className="text-muted-foreground">
                      dia {c.diaFechamento}
                    </span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums max-md:hidden">
                  {f ? (
                    diaMes(f.vencimento)
                  ) : (
                    <span className="text-muted-foreground">
                      dia {c.diaVencimento}
                    </span>
                  )}
                </TableCell>
                <TableCell className="max-sm:hidden">
                  <SituacaoFatura fatura={f} />
                </TableCell>
                <TableCell className="text-right">
                  <ValorFatura fatura={f} noApp={noApp[`${c.id}:${mes}`]} />
                </TableCell>
                <TableCell className="pr-4">
                  <AcoesFatura
                    fatura={f}
                    cartao={c}
                    mes={mes}
                    noCaixa={noCaixa}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="pl-4 font-semibold md:hidden">
              Total
            </TableCell>
            <TableCell className="max-sm:hidden md:hidden" />
            <TableCell className="pl-4 font-semibold max-md:hidden" colSpan={4}>
              Total de {titulo}
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {total ? formatarBRL(total) : "—"}
            </TableCell>
            <TableCell className="pr-4" />
          </TableRow>
        </TableFooter>
      </Table>
    </Card>
  );
}

const statusDa = (fatura: Fatura) =>
  STATUS[fatura.status] ?? {
    rotulo: fatura.status,
    classe: "text-muted-foreground",
  };

/** Status da fatura e, se houver, quanto já foi pago ou quanto falta. */
function SituacaoFatura({ fatura }: { fatura: Fatura | null | undefined }) {
  if (!fatura || !fatura.valor)
    return <span className="text-muted-foreground">—</span>;
  const status = statusDa(fatura);
  const falta = fatura.status !== "PAID" && fatura.saldo > 0;
  return (
    <>
      <p className={cn("whitespace-nowrap", status.classe)}>{status.rotulo}</p>
      {(falta || (fatura.pago > 0 && fatura.pago !== fatura.valor)) && (
        <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {falta
            ? `falta ${formatarBRL(fatura.saldo)}`
            : `pago ${formatarBRL(fatura.pago)}`}
        </p>
      )}
    </>
  );
}

/**
 * Valor da fatura (ou "—" sem fatura); no celular, o status vai embaixo. Se a soma
 * das compras no app não bate com o valor do banco, ela aparece embaixo.
 */
function ValorFatura({
  fatura,
  noApp,
}: {
  fatura: Fatura | null | undefined;
  noApp: TotaisNoApp[string] | undefined;
}) {
  const valor = fatura?.valor || 0;
  const app =
    noApp && Math.abs(noApp.valor - valor) >= 0.005 ? (
      <span
        className="text-xs whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400"
        title={`${noApp.compras} ${noApp.compras === 1 ? "compra" : "compras"} no app`}
      >
        app {formatarBRL(noApp.valor)}
      </span>
    ) : null;
  if (!fatura || !fatura.valor)
    return app ? (
      <span className="inline-flex flex-col items-end">
        <span className="text-muted-foreground">—</span>
        {app}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  const status = statusDa(fatura);
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular-nums">{formatarBRL(fatura.valor)}</span>
      <span
        className={cn("text-xs whitespace-nowrap sm:hidden", status.classe)}
      >
        {status.rotulo}
      </span>
      {app}
    </span>
  );
}

/** Atualizar a fatura no Despezzas, detalhá-la e lançá-la no fluxo de caixa. */
function AcoesFatura({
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
  return (
    <span className="inline-flex items-center gap-1">
      {/* Antes da primeira importação do cartão não há fatura a consultar. */}
      {mes >= cartao.desde && (
        <AtualizarFatura cartaoId={cartao.id} mes={mes} cartao={cartao.nome} />
      )}
      <Link
        href={`/faturas/${cartao.id}/${mes}`}
        aria-label={`Detalhar a fatura ${cartao.nome}`}
        title="Detalhar"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ReceiptText className="size-3.5" />
      </Link>
      {fatura && fatura.valor ? (
        <ExportarFatura
          cartaoId={cartao.id}
          mes={mes}
          cartao={cartao.nome}
          valor={fatura.valor}
          noCaixa={noCaixa[`${cartao.id}:${mes}`]}
        />
      ) : (
        // Mantém o alinhamento dos botões entre as linhas.
        <span className="w-[1.75rem]" aria-hidden />
      )}
    </span>
  );
}

/** Cartões de crédito do Despezzas, com ciclo, total do ano e a fatura do mês atual. */
function ListaCartoes({
  cartoes,
  meses,
  ano,
  mesAtual,
}: {
  cartoes: CartaoFatura[];
  meses: FaturasDoAno["meses"];
  ano: number;
  mesAtual: string;
}) {
  const doAnoAtual = meses.some((m) => m.mes === mesAtual);
  const linhas = cartoes.map((c) => {
    const valores = meses.flatMap((m) => {
      const f = m.faturas[c.id];
      return f && f.valor ? [f.valor] : [];
    });
    const total = valores.reduce((s, v) => s + v, 0);
    return {
      cartao: c,
      total,
      media: valores.length ? total / valores.length : 0,
      qtd: valores.length,
      atual: meses.find((m) => m.mes === mesAtual)?.faturas[c.id] ?? null,
    };
  });
  const totalAno = linhas.reduce((s, l) => s + l.total, 0);
  const limiteTotal = cartoes.reduce(
    (s, c) => s + (!c.ilimitado && c.limite ? c.limite : 0),
    0,
  );

  return (
    <Card className="py-0">
      <Table>
        <caption className="sr-only">
          Cartões de crédito e suas faturas em {ano}
        </caption>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Cartão</TableHead>
            <TableHead className="max-xl:hidden">
              Fechamento / vencimento
            </TableHead>
            <TableHead className="text-right max-lg:hidden">Limite</TableHead>
            {doAnoAtual && (
              <TableHead className="text-right max-lg:hidden">
                Fatura do mês
              </TableHead>
            )}
            <TableHead className="text-right max-xl:hidden">
              Média {ano}
            </TableHead>
            <TableHead className="pr-4 text-right">Total {ano}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map(({ cartao: c, total, media, qtd, atual }) => {
            const status = atual && atual.valor ? STATUS[atual.status] : null;
            return (
              <TableRow key={c.id}>
                <TableCell className="pl-4 max-xl:whitespace-normal">
                  <p className="font-medium">{c.nome}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.banco ?? "Manual"}
                    {/* Sem as colunas (telas menores), ciclo e limite vão para baixo do nome. */}
                    <span className="xl:hidden">
                      {" "}
                      · fecha dia {c.diaFechamento}, vence dia {c.diaVencimento}
                    </span>
                    {!c.ilimitado && c.limite ? (
                      <span className="lg:hidden">
                        {" "}
                        · limite {formatarBRL(c.limite)}
                      </span>
                    ) : null}
                  </p>
                </TableCell>
                <TableCell className="max-xl:hidden">
                  <p>Fecha dia {c.diaFechamento}</p>
                  <p className="text-xs text-muted-foreground">
                    Vence dia {c.diaVencimento}
                  </p>
                </TableCell>
                <TableCell className="text-right max-lg:hidden">
                  <Limite cartao={c} />
                </TableCell>
                {doAnoAtual && (
                  <TableCell className="text-right max-lg:hidden">
                    {atual && atual.valor ? (
                      <span className="inline-flex flex-col items-end">
                        <span className="tabular-nums">
                          {formatarBRL(atual.valor)}
                        </span>
                        {status && (
                          <span className={cn("text-xs", status.classe)}>
                            {status.rotulo} · vence {diaMes(atual.vencimento)}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell className="text-right tabular-nums max-xl:hidden">
                  {qtd ? (
                    <span
                      title={`${qtd} ${qtd === 1 ? "fatura" : "faturas"} no ano`}
                    >
                      {formatarBRL(media)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="pr-4 text-right font-semibold tabular-nums">
                  {total ? (
                    formatarBRL(total)
                  ) : (
                    <span className="font-normal text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        {cartoes.length > 1 && (
          <TableFooter>
            <TableRow>
              <TableCell className="pl-4 font-semibold">
                {cartoes.length} cartões
              </TableCell>
              <TableCell className="max-xl:hidden" />
              <TableCell className="text-right tabular-nums max-lg:hidden">
                {limiteTotal > 0 && formatarBRL(limiteTotal)}
              </TableCell>
              {doAnoAtual && <TableCell className="max-lg:hidden" />}
              <TableCell className="max-xl:hidden" />
              <TableCell className="pr-4 text-right font-semibold tabular-nums">
                {formatarBRL(totalAno)}
              </TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </Card>
  );
}

/** Limite do cartão, o disponível e uma barra com a parte já usada. */
function Limite({ cartao: c }: { cartao: CartaoFatura }) {
  if (c.ilimitado)
    return <span className="text-muted-foreground">Sem limite</span>;
  if (!c.limite) return <span className="text-muted-foreground">—</span>;
  const disponivel = c.disponivel ?? null;
  const usado =
    disponivel == null
      ? null
      : Math.min(Math.max((c.limite - disponivel) / c.limite, 0), 1);
  return (
    <span
      className="ml-auto inline-flex w-36 flex-col items-end gap-1"
      title={
        usado == null
          ? undefined
          : `${Math.round(usado * 100)}% do limite usado`
      }
    >
      <span className="tabular-nums">{formatarBRL(c.limite)}</span>
      {disponivel != null && (
        <>
          <span
            className="h-1 w-full overflow-hidden rounded-full bg-muted"
            role="meter"
            aria-label="Limite usado"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((usado ?? 0) * 100)}
          >
            <span
              className="block h-full rounded-full bg-foreground/70"
              style={{ width: `${(usado ?? 0) * 100}%` }}
            />
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatarBRL(disponivel)} disponível
          </span>
        </>
      )}
    </span>
  );
}
