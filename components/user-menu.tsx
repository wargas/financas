import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { MenuUsuario } from "@/components/menu-usuario";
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
      <SidebarMenuItem>
        <MenuUsuario nome={name} email={email} iniciais={iniciais} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
