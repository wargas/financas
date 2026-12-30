import { Suspense } from "react";
import { DespezzasForm } from "@/components/configuracoes/despezzas-form";
import { WhatsappForm } from "@/components/configuracoes/whatsapp-form";
import { PreferenciasForm } from "@/components/configuracoes/preferencias-form";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { credencialDespezzas } from "@financas/core/configuracoes/despezzas";
import { preferencias } from "@financas/core/configuracoes/preferencias";
import { configWhatsapp } from "@financas/core/configuracoes/whatsapp";
import { requireUser } from "@/lib/session";

const TITULO = "Configurações";

export default function ConfiguracoesPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <EsqueletoPagina
            grafico
            tabela
            rotulo="Carregando as configurações"
          />
        </>
      }
    >
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const [credencial, whatsapp, prefs] = await Promise.all([
    credencialDespezzas(user.id),
    configWhatsapp(user.id),
    preferencias(user.id),
  ]);
  return (
    <>
      <PageHeader titulo={TITULO} />
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <DespezzasForm credencial={credencial} />
        <PreferenciasForm preferencias={prefs} />
        <WhatsappForm config={whatsapp} />
      </main>
    </>
  );
}
