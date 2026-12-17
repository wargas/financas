"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronsUpDown,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { signOut } from "@/lib/auth-client";

const TEMAS = [
  ["light", "Claro", Sun],
  ["dark", "Escuro", Moon],
  ["system", "Sistema", Monitor],
] as const;

/** Usuário no rodapé da barra lateral: menu com configurações, tema e sair. */
export function MenuUsuario({
  nome,
  email,
  iniciais,
}: {
  nome: string;
  email: string;
  iniciais: string;
}) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            aria-label="Menu do usuário"
            className="data-popup-open:bg-sidebar-accent"
          />
        }
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium">
          {iniciais}
        </div>
        <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
          <span className="truncate font-medium">{nome}</span>
          <span className="truncate text-xs text-muted-foreground">
            {email}
          </span>
        </div>
        <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? "bottom" : "right"}
        align="end"
        sideOffset={8}
        className="w-60"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="grid text-sm leading-tight">
            <span className="truncate font-medium text-foreground">{nome}</span>
            <span className="truncate text-xs">{email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          render={<Link href="/configuracoes" />}
          onClick={() => setOpenMobile(false)}
        >
          <Settings /> Configurações
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Sun className="dark:hidden" />
            <Moon className="hidden dark:block" />
            Tema
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-36">
            <DropdownMenuRadioGroup
              value={theme ?? "system"}
              onValueChange={(v) => setTheme(String(v))}
            >
              {TEMAS.map(([valor, nomeTema, Icone]) => (
                <DropdownMenuRadioItem key={valor} value={valor}>
                  <Icone /> {nomeTema}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await signOut();
            router.push("/login");
            router.refresh();
          }}
        >
          <LogOut /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
