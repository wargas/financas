import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { SairButton } from "@/components/sair-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";

export async function UserMenu() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { name, email } = session.user;
  const iniciais = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <SidebarMenu>
      <SidebarMenuItem className="flex items-center gap-2 p-1 group-data-[collapsible=icon]:p-0">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium">
          {iniciais}
        </div>
        <div className="grid min-w-0 flex-1 text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate font-medium">{name}</span>
          <span className="truncate text-xs text-muted-foreground">{email}</span>
        </div>
        <div className="flex group-data-[collapsible=icon]:hidden">
          <ThemeToggle />
          <SairButton />
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
