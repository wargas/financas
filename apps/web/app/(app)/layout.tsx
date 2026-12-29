import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { UserMenu } from "@/components/user-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { pendentesDeImportar } from "@financas/core/importacao/pendentes";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/** Pendências do Despezzas para o aviso no menu (lidas em streaming, sem travar a página). */
async function pendentesDoUsuario() {
  // Sem sessão, sem aviso: o redirecionamento para o login fica com as páginas.
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? pendentesDeImportar(session.user.id) : null;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar
        pendentes={pendentesDoUsuario()}
        footer={
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        }
      />
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}
