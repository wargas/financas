import { Suspense } from "react";
import { DespezzasForm } from "@/components/configuracoes/despezzas-form";
import { WhatsappForm } from "@/components/configuracoes/whatsapp-form";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { credencialDespezzas } from "@financas/core/configuracoes/despezzas";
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
  const [credencial, whatsapp] = await Promise.all([
    credencialDespezzas(user.id),
    configWhatsapp(user.id),
  ]);
  return (
    <>
      <PageHeader titulo={TITULO} />
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <DespezzasForm credencial={credencial} />
        <WhatsappForm config={whatsapp} />
      </main>
    </>
  );
}
