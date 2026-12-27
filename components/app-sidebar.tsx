"use client";

import { Suspense, use, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Building2,
  CalendarRange,
  ChartColumn,
  CreditCard,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Layers,
  Repeat,
  ShoppingBasket,
  Tags,
  Wallet,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import type { PendentesImportacao } from "@/lib/importacao/tipos";
import { formatarBRL } from "@/lib/format";

const itens = [
  { href: "/", titulo: "Dashboard", icone: LayoutDashboard },
  { href: "/caixa", titulo: "Fluxo de caixa", icone: Landmark },
  { href: "/contas", titulo: "Contas", icone: Building2 },
  { href: "/faturas", titulo: "Cartões", icone: CreditCard },
  { href: "/planejamento", titulo: "Planejamento", icone: CalendarRange },
  { href: "/relatorio", titulo: "Relatórios", icone: ChartColumn },
  { href: "/categorias", titulo: "Categorias", icone: Tags },
  { href: "/emprestimos", titulo: "Empréstimos", icone: HandCoins },
  { href: "/assinaturas", titulo: "Assinaturas", icone: Repeat },
  { href: "/parceladas", titulo: "Parceladas", icone: Layers },
  { href: "/estoque", titulo: "Estoque", icone: ShoppingBasket },
];

/** Chaves já avisadas no toast (no navegador), para avisar só do que é novo. */
const CHAVE_AVISADOS = "importar-avisados";

/** Pendências do Despezzas (null = sem credenciais ou falha: sem aviso). */
type Pendencias = Promise<PendentesImportacao | null>;

export function AppSidebar({
  footer,
  pendentes,
}: {
  footer?: React.ReactNode;
  /** Lançamentos do Despezzas ainda não importados: viram aviso no item Lançamentos. */
  pendentes?: Pendencias;
}) {
  return (
    <>
      {pendentes && (
        <Suspense fallback={null}>
          <ToastPendentes pendentes={pendentes} />
        </Suspense>
      )}
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link href="/" />}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Wallet className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="font-semibold">Finanças</span>
                  <span className="text-xs text-muted-foreground">
                    Planejador anual
                  </span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              {/* O caminho só é conhecido na requisição em rotas dinâmicas
                  (ex.: /faturas/[cartão]/[mês]): até lá, o menu sem item ativo. */}
              <Suspense
                fallback={
                  <MenuPrincipal pathname={null} pendentes={pendentes} />
                }
              >
                <MenuDoCaminho pendentes={pendentes} />
              </Suspense>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>{footer}</SidebarFooter>
        <SidebarRail />
      </Sidebar>
    </>
  );
}

function MenuDoCaminho({ pendentes }: { pendentes?: Pendencias }) {
  return <MenuPrincipal pathname={usePathname()} pendentes={pendentes} />;
}

/** Itens do menu; `pathname` null = nenhum destacado como ativo. */
function MenuPrincipal({
  pathname,
  pendentes,
}: {
  pathname: string | null;
  pendentes?: Pendencias;
}) {
  const ativo = (href: string) =>
    pathname !== null &&
    (href === "/" ? pathname === "/" : pathname.startsWith(href));
  return (
    <SidebarMenu>
      {itens.slice(0, 1).map((item) => (
        <SidebarMenuItem key={item.href}>
          <SidebarMenuButton
            isActive={ativo(item.href)}
            tooltip={item.titulo}
            render={<Link href={item.href} />}
          >
            <item.icone />
            <span>{item.titulo}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
      {pendentes ? (
        <Suspense fallback={<ItemLancamentos ativo={ativo("/lancamentos")} />}>
          <ItemLancamentosComAviso
            pendentes={pendentes}
            ativo={ativo("/lancamentos")}
          />
        </Suspense>
      ) : (
        <ItemLancamentos ativo={ativo("/lancamentos")} />
      )}
      {itens.slice(1).map((item) => (
        <SidebarMenuItem key={item.href}>
          <SidebarMenuButton
            isActive={ativo(item.href)}
            tooltip={item.titulo}
            render={<Link href={item.href} />}
          >
            <item.icone />
            <span>{item.titulo}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

/** Link que abre a conciliação com o Despezzas nos lançamentos, no período dos pendentes. */
const linkConciliar = (d: PendentesImportacao) =>
  `/lancamentos?conciliar=${d.de}_${d.ate}`;

/** Item Lançamentos; com pendentes no Despezzas, o número deles e o link abre a conciliação. */
function ItemLancamentos({
  ativo,
  href = "/lancamentos",
  qtd = 0,
}: {
  ativo: boolean;
  href?: string;
  qtd?: number;
}) {
  const rotulo = qtd === 1 ? "1 lançamento novo" : `${qtd} lançamentos novos`;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={ativo}
        tooltip={qtd ? `Lançamentos · ${rotulo} no Despezzas` : "Lançamentos"}
        render={<Link href={href} />}
      >
        <ArrowLeftRight />
        <span>Lançamentos</span>
        {qtd > 0 && <span className="sr-only">, {rotulo} no Despezzas</span>}
      </SidebarMenuButton>
      {qtd > 0 && (
        <>
          <SidebarMenuBadge className="bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground">
            {qtd > 99 ? "99+" : qtd}
          </SidebarMenuBadge>
          {/* Menu recolhido (só ícones): um ponto no lugar do número. */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-primary group-data-[collapsible=icon]:block"
          />
        </>
      )}
    </SidebarMenuItem>
  );
}

/** Item Lançamentos com o número de pendentes. */
function ItemLancamentosComAviso({
  pendentes,
  ativo,
}: {
  pendentes: Pendencias;
  ativo: boolean;
}) {
  const dados = use(pendentes);
  const itens = dados?.itens ?? [];
  const href = dados && itens.length ? linkConciliar(dados) : "/lancamentos";
  return <ItemLancamentos ativo={ativo} href={href} qtd={itens.length} />;
}

/**
 * Toast quando chega algo novo do Despezzas. Fica fora do menu: no celular o
 * menu é uma gaveta que só monta o conteúdo quando aberta.
 */
function ToastPendentes({ pendentes }: { pendentes: Pendencias }) {
  const dados = use(pendentes);
  const router = useRouter();

  useEffect(() => {
    if (!dados) return;
    const atuais = dados.itens.map((i) => i.chave);
    let avisados: string[] = [];
    try {
      avisados = JSON.parse(localStorage.getItem(CHAVE_AVISADOS) ?? "[]");
    } catch {}
    const conhecidos = new Set(avisados);
    const novos = dados.itens.filter((i) => !conhecidos.has(i.chave));
    // Guarda só os pendentes de agora: o que foi importado sai da lista.
    localStorage.setItem(CHAVE_AVISADOS, JSON.stringify(atuais));
    if (!novos.length) return;
    const n = novos.length;
    toast(
      n === 1
        ? "1 lançamento novo no Despezzas"
        : `${n} lançamentos novos no Despezzas`,
      {
        description: [
          ...novos
            .slice(0, 3)
            .map(
              (i) =>
                `${i.titulo} · ${i.tipo === "despesa" ? "−" : "+"} ${formatarBRL(i.valor)}`,
            ),
          ...(n > 3 ? [`e mais ${n - 3}`] : []),
        ].join("\n"),
        classNames: { description: "whitespace-pre-line" },
        duration: 10_000,
        action: {
          label: "Conciliar",
          onClick: () => router.push(linkConciliar(dados)),
        },
      },
    );
    // Só ao receber os dados (uma vez por carregamento do layout).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  return null;
}
