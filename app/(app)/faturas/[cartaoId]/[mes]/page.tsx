import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { ComprasNoApp } from "@/components/faturas/compras-no-app";
import { ComprasNoDespezzas } from "@/components/faturas/compras-no-despezzas";
import { ExportarFatura } from "@/components/faturas/exportar-fatura";
import { SeletorCartao } from "@/components/faturas/seletor-cartao";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listarCategorias } from "@/lib/categorias/queries";
import { formatarCompetencia, hojeISO, mesValido } from "@/lib/datas";
import { somarMesesFatura } from "@/lib/faturas/ciclo";
import { faturasNoCaixa } from "@/lib/faturas/caixa";
import { comprasNoApp } from "@/lib/faturas/compras";
import {
  cartoesDoDespezzas,
  faturaGuardada,
  type Fatura,
  type StatusFatura,
} from "@/lib/faturas/despezzas";
import { formatarBRL } from "@/lib/format";
import {
  listarOrigensDosLancamentos,
  listarTags,
} from "@/lib/lancamentos/queries";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const STATUS: Record<StatusFatura, { rotulo: string; classe: string }> = {
  PAID: { rotulo: "Paga", classe: "text-muted-foreground" },
  OPEN: { rotulo: "Aberta", classe: "text-amber-700 dark:text-amber-400" },
  CLOSED: { rotulo: "Fechada", classe: "text-sky-700 dark:text-sky-400" },
  LATE: { rotulo: "Atrasada", classe: "text-destructive" },
  FUTURE: { rotulo: "Futura", classe: "text-muted-foreground" },
};
const diaMesAno = (iso: string) =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export default function DetalheFaturaPage({
  params,
}: PageProps<"/faturas/[cartaoId]/[mes]">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Fatura" />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({
  params,
}: Pick<PageProps<"/faturas/[cartaoId]/[mes]">, "params">) {
  const user = await requireUser();
  const p = await params;
  const mes = mesValido(p.mes);
  const cartaoId = decodeURIComponent(p.cartaoId);
  if (!mes || !/^[0-9a-f-]{36}$/i.test(cartaoId)) notFound();

  const [guardada, compras, categorias, tags, origens, noCaixa, cartoes] =
    await Promise.all([
      faturaGuardada(user.id, cartaoId, mes),
      comprasNoApp(user.id, cartaoId, mes),
      listarCategorias(user.id),
      listarTags(user.id),
      listarOrigensDosLancamentos(user.id),
      faturasNoCaixa(user.id, Number(mes.slice(0, 4))),
      cartoesDoDespezzas(user.id),
    ]);
  const cartao = guardada.cartao ?? cartoes.find((c) => c.id === cartaoId);
  if (!cartao) notFound();
  const { fatura } = guardada;

  const titulo = `${cartao.nome} · ${formatarCompetencia(mes)}`;
  const href = (m: string) => `/faturas/${cartaoId}/${m}`;
  const voltar = `/faturas?${new URLSearchParams({ ano: mes.slice(0, 4), aba: "faturas", mes: mes.slice(5, 7) })}`;
  const noApp = compras
    .filter((c) => !c.semEfeito)
    .reduce((s, c) => s + c.naFatura.valor, 0);

  return (
    <>
      <PageHeader titulo={titulo}>
        {cartoes.length > 1 && (
          <SeletorCartao
            cartoes={(cartoes.some((c) => c.id === cartaoId)
              ? cartoes
              : [cartao, ...cartoes]
            ).map((c) => ({ id: c.id, nome: c.nome }))}
            cartaoId={cartaoId}
            mes={mes}
          />
        )}
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href={voltar} />}
        >
          <List /> Todas as faturas
        </Button>
        <nav className="flex items-center gap-1" aria-label="Fatura">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Fatura anterior"
            nativeButton={false}
            render={<Link href={href(somarMesesFatura(mes, -1))} />}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Próxima fatura"
            nativeButton={false}
            render={<Link href={href(somarMesesFatura(mes, 1))} />}
          >
            <ChevronRight />
          </Button>
        </nav>
      </PageHeader>
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">
        <Resumo
          fatura={fatura}
          noApp={noApp}
          compras={compras.length}
          cartao={cartao}
          lancar={
            noApp > 0 ? (
              <ExportarFatura
                cartaoId={cartaoId}
                mes={mes}
                cartao={cartao.nome}
                valor={noApp}
                noCaixa={noCaixa[`${cartaoId}:${mes}`]}
                fonte="app"
                texto="Lançar no caixa"
                className="-ml-2"
              />
            ) : null
          }
        />
        <ComprasNoApp
          compras={compras}
          cartaoId={cartaoId}
          mes={mes}
          categorias={categorias}
          tagsExistentes={tags}
          origens={origens}
          dataPadrao={hojeISO()}
        />
        <ComprasNoDespezzas cartaoId={cartaoId} mes={mes} />
      </main>
    </>
  );
}

/** Soma no app, valor do banco (Despezzas, guardado), a diferença e o ciclo. */
function Resumo({
  fatura,
  noApp,
  compras,
  cartao,
  lancar,
}: {
  fatura: Fatura | null;
  noApp: number;
  compras: number;
  /** Botão de lançar no fluxo de caixa o valor apurado no app. */
  lancar: React.ReactNode;
  cartao: {
    banco: string | null;
    diaFechamento: number;
    diaVencimento: number;
  };
}) {
  const status = fatura
    ? (STATUS[fatura.status] ?? {
        rotulo: fatura.status,
        classe: "text-muted-foreground",
      })
    : null;
  const diferenca = fatura ? noApp - fatura.valor : null;
  const bate = diferenca != null && Math.abs(diferenca) < 0.005;
  const itens: {
    rotulo: string;
    valor: React.ReactNode;
    dica: React.ReactNode;
    acao?: React.ReactNode;
  }[] = [
    {
      rotulo: "No app",
      valor: formatarBRL(noApp),
      dica: `${compras} ${compras === 1 ? "compra" : "compras"}`,
      acao: lancar,
    },
    {
      rotulo: "No banco (Despezzas)",
      valor: fatura ? formatarBRL(fatura.valor) : "—",
      dica: status ? (
        <span className={status.classe}>
          {status.rotulo}
          {fatura!.status !== "PAID" && fatura!.saldo > 0
            ? ` · falta ${formatarBRL(fatura!.saldo)}`
            : fatura!.pago > 0
              ? ` · pago ${formatarBRL(fatura!.pago)}`
              : ""}
        </span>
      ) : (
        "sem fatura guardada"
      ),
    },
    {
      rotulo: "Diferença",
      valor:
        diferenca == null ? (
          "—"
        ) : (
          <span className={cn(!bate && "text-amber-700 dark:text-amber-400")}>
            {formatarBRL(diferenca)}
          </span>
        ),
      dica:
        diferenca == null
          ? "sem o valor do banco"
          : bate
            ? "o app bate com o banco"
            : diferenca > 0
              ? "o app tem a mais"
              : "falta no app",
    },
    {
      rotulo: "Fechamento / vencimento",
      valor: fatura
        ? `${diaMesAno(fatura.fechamento).slice(0, 5)} · ${diaMesAno(fatura.vencimento).slice(0, 5)}`
        : `dia ${cartao.diaFechamento} · dia ${cartao.diaVencimento}`,
      dica: cartao.banco ?? "Cartão manual",
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
      {itens.map((i) => (
        <div key={i.rotulo} className="rounded-xl border p-3">
          <dt className="text-xs text-muted-foreground">{i.rotulo}</dt>
          <dd className="text-base font-semibold tabular-nums md:text-lg">
            {i.valor}
          </dd>
          <dd className="text-xs text-muted-foreground">{i.dica}</dd>
          {i.acao && <dd className="mt-1">{i.acao}</dd>}
        </div>
      ))}
    </dl>
  );
}
