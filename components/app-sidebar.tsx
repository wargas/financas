"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Building2,
  CalendarRange,
  ChartColumn,
  CreditCard,
  Download,
  HandCoins,
  Landmark,
  LayoutDashboard,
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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

const itens = [
  { href: "/", titulo: "Dashboard", icone: LayoutDashboard },
  { href: "/lancamentos", titulo: "Lançamentos", icone: ArrowLeftRight },
  { href: "/caixa", titulo: "Fluxo de caixa", icone: Landmark },
  { href: "/contas", titulo: "Contas", icone: Building2 },
  { href: "/faturas", titulo: "Cartões", icone: CreditCard },
  { href: "/planejamento", titulo: "Planejamento", icone: CalendarRange },
  { href: "/relatorio", titulo: "Relatórios", icone: ChartColumn },
  { href: "/categorias", titulo: "Categorias", icone: Tags },
  { href: "/emprestimos", titulo: "Empréstimos", icone: HandCoins },
  { href: "/assinaturas", titulo: "Assinaturas", icone: Repeat },
  { href: "/estoque", titulo: "Estoque", icone: ShoppingBasket },
  { href: "/importar", titulo: "Importar", icone: Download },
];

export function AppSidebar({ footer }: { footer?: React.ReactNode }) {
  const pathname = usePathname();
  const ativo = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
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
            <SidebarMenu>
              {itens.map((item) => (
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
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>{footer}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
