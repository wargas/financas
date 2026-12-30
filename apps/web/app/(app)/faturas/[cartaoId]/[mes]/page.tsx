import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CabecalhoFatura } from "@/components/faturas/cabecalho-fatura";
import { ComprasNoApp } from "@/components/faturas/compras-no-app";
import { ComprasNoDespezzas } from "@/components/faturas/compras-no-despezzas";
import { ExportarFatura } from "@/components/faturas/exportar-fatura";
import { OrigemPizza } from "@/components/faturas/origem-pizza";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { listarCategorias } from "@financas/core/categorias/queries";
import { hojeISO, mesValido } from "@financas/core/datas";
import { faturasNoCaixa } from "@financas/core/faturas/caixa";
import {
  comprasNoApp,
  origemDaFatura,
  resumoDaFatura,
  type OrigemNaFatura,
} from "@financas/core/faturas/compras";
import {
  cartoesDoDespezzas,
  faturaGuardada,
  type Fatura,
  type StatusFatura,
} from "@financas/core/faturas/despezzas";
import { formatarBRL } from "@financas/core/format";
import {
  faturasProjetadas,
  type FaturaProjetadaNoFechamento,
} from "@financas/core/faturas/projecao";
import { descreverProjecao } from "@financas/core/faturas/projecao-texto";
import {
  listarOrigensDosLancamentos,
  listarTags,
} from "@financas/core/lancamentos/queries";
import { cartaoRemovido } from "@financas/core/faturas/removidos";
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
          {/* Trocando de cartão ou mês, o cabeçalho continua (lê a URL); no
              primeiro carregamento, um cabeçalho simples. */}
          <Suspense fallback={<PageHeader titulo="Fatura" />}>
            <CabecalhoFatura />
          </Suspense>
          <Carregando />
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
  // Fora do Despezzas, vale o cartão removido que ainda tem compras no app.
  const cartao =
    guardada.cartao ??
    cartoes.find((c) => c.id === cartaoId) ??
    (await cartaoRemovido(user.id, cartaoId));
  if (!cartao) notFound();
  const { fatura } = guardada;
  // Na fatura aberta, quanto ela deve fechar.
  const projecao =
    fatura?.status === "OPEN"
      ? ((
          await faturasProjetadas(user.id, {
            cartoes: [cartao],
            meses: [{ mes, faturas: { [cartaoId]: fatura } }],
          })
        )[cartaoId] ?? null)
      : null;

  const resumo = resumoDaFatura(compras);
  const noApp = resumo.soma;

  return (
    <>
      <CabecalhoFatura
        cartoes={(cartoes.some((c) => c.id === cartaoId)
          ? cartoes
          : [cartao, ...cartoes]
        ).map((c) => ({ id: c.id, nome: c.nome }))}
        cartaoId={cartaoId}
        mes={mes}
      />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">
        <Resumo
          fatura={fatura}
          noApp={noApp}
          compras={compras.length}
          divisao={resumo}
          origens={origemDaFatura(compras)}
          projecao={projecao}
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
        {cartao.removido ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            Este cartão foi removido do Despezzas: não dá para consultar as
            compras dele lá.
          </p>
        ) : (
          <ComprasNoDespezzas cartaoId={cartaoId} mes={mes} />
        )}
      </main>
    </>
  );
}

/** Enquanto a fatura carrega: o lugar dos cards e da lista de compras. */
function Carregando() {
  return (
    <main
      className="flex flex-1 flex-col gap-6 p-4 md:p-6"
      aria-busy="true"
      aria-label="Carregando a fatura"
    >
      <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-5">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton
            key={i}
            className={
              i === 3 ? "col-span-2 h-28 rounded-xl" : "h-28 rounded-xl"
            }
          />
        ))}
      </div>
      <Skeleton className="h-6 w-48 rounded-md" />
      <Skeleton className="h-96 rounded-xl" />
    </main>
  );
}

/** Soma no app, valor do banco (Despezzas, guardado) com a diferença para o app, e o ciclo. */
function Resumo({
  fatura,
  noApp,
  compras,
  divisao,
  origens,
  projecao,
  cartao,
  lancar,
}: {
  fatura: Fatura | null;
  noApp: number;
  compras: number;
  /** Quanto da soma no app vem de compras à vista e de parceladas. */
  divisao: ReturnType<typeof resumoDaFatura>;
  /** A fatura pelo mês em que as compras foram feitas. */
  origens: OrigemNaFatura[];
  /** Na fatura aberta, a projeção no fechamento. */
  projecao: FaturaProjetadaNoFechamento | null;
  /** Botão de lançar no fluxo de caixa o valor apurado no app. */
  lancar: React.ReactNode;
  cartao: {
    banco: string | null;
    diaFechamento: number;
    diaVencimento: number;
    removido?: boolean;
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
    /** Ocupa duas colunas no desktop. */
    largo?: boolean;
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
      dica: (
        <>
          {status ? (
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
          )}
          {diferenca != null && (
            <span
              className={cn(
                "block",
                !bate && "text-amber-700 dark:text-amber-400",
              )}
            >
              {bate
                ? "o app bate com o banco"
                : diferenca > 0
                  ? `o app tem ${formatarBRL(diferenca)} a mais`
                  : `falta ${formatarBRL(-diferenca)} no app`}
            </span>
          )}
        </>
      ),
    },
    {
      rotulo: "À vista × parceladas",
      valor: (
        <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
          <DivisaoFatura {...divisao} />
          {origens.length > 0 && (
            <div className="flex flex-col gap-1.5 text-sm font-normal max-sm:border-t max-sm:pt-3 sm:border-l sm:pl-5">
              <span className="text-xs text-muted-foreground">
                Por mês da compra
              </span>
              <OrigemPizza origens={origens} />
            </div>
          )}
        </div>
      ),
      dica: null,
      largo: true,
    },
    projecao && fatura
      ? {
          rotulo: "Projeção no fechamento",
          valor: (
            <span title={descreverProjecao(projecao).detalhe}>
              {formatarBRL(projecao.projetada)}
            </span>
          ),
          dica: (
            <>
              {descreverProjecao(projecao).conta}
              <span className="block">
                fecha {diaMesAno(fatura.fechamento).slice(0, 5)} · vence{" "}
                {diaMesAno(fatura.vencimento).slice(0, 5)}
              </span>
            </>
          ),
        }
      : {
          rotulo: "Fechamento / vencimento",
          valor: fatura
            ? `${diaMesAno(fatura.fechamento).slice(0, 5)} · ${diaMesAno(fatura.vencimento).slice(0, 5)}`
            : cartao.diaFechamento > 0
              ? `dia ${cartao.diaFechamento} · dia ${cartao.diaVencimento}`
              : "—",
          dica: cartao.removido
            ? "Cartão removido do Despezzas"
            : (cartao.banco ?? "Cartão manual"),
        },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-5">
      {itens.map((i) => (
        <div
          key={i.rotulo}
          className={cn("rounded-xl border p-3", i.largo && "col-span-2")}
        >
          <dt className="text-xs text-muted-foreground">{i.rotulo}</dt>
          <dd className="text-base font-semibold tabular-nums md:text-lg">
            {i.valor}
          </dd>
          {i.dica != null && (
            <dd className="text-xs text-muted-foreground">{i.dica}</dd>
          )}
          {i.acao && <dd className="mt-1">{i.acao}</dd>}
        </div>
      ))}
    </dl>
  );
}

/**
 * Soma no app dividida entre compras à vista (uma parcela) e parceladas: os dois
 * valores, a parte de cada um e uma barra com a proporção.
 */
function DivisaoFatura({
  soma: total,
  aVista: { valor: vista, compras: aVista },
  parceladas: { valor: parcelado, compras: parceladas },
}: ReturnType<typeof resumoDaFatura>) {
  // Com estornos, as partes podem passar de 100% ou ficar negativas: a barra só
  // mostra a proporção entre as partes positivas.
  const base = Math.max(vista, 0) + Math.max(parcelado, 0);
  const pVista = base ? Math.max(vista, 0) / base : 0;
  const pct = (v: number) =>
    total > 0 ? ` · ${Math.round((v / total) * 100)}%` : "";
  const linhas = [
    { rotulo: "À vista", valor: vista, qtd: aVista, cor: "bg-foreground/70" },
    {
      rotulo: "Parceladas",
      valor: parcelado,
      qtd: parceladas,
      cor: "bg-foreground/25",
    },
  ];
  return (
    <span className="flex flex-col gap-1.5 text-sm font-normal">
      {base > 0 && (
        <span
          className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full"
          role="img"
          aria-label={`À vista ${Math.round(pVista * 100)}%, parceladas ${Math.round((1 - pVista) * 100)}%`}
        >
          {pVista > 0 && (
            <span
              className="h-full rounded-full bg-foreground/70"
              style={{ width: `${pVista * 100}%` }}
            />
          )}
          {pVista < 1 && (
            <span className="h-full flex-1 rounded-full bg-foreground/25" />
          )}
        </span>
      )}
      {linhas.map((l) => (
        <span key={l.rotulo} className="flex items-baseline gap-2">
          <span
            className={cn("size-2 shrink-0 rounded-full", l.cor)}
            aria-hidden
          />
          <span className="text-muted-foreground">{l.rotulo}</span>
          <span className="ml-auto font-medium tabular-nums">
            {formatarBRL(l.valor)}
          </span>
        </span>
      ))}
      <span className="text-xs text-muted-foreground">
        {aVista} à vista{pct(vista)} · {parceladas}{" "}
        {parceladas === 1 ? "parcelada" : "parceladas"}
        {pct(parcelado)}
      </span>
    </span>
  );
}
