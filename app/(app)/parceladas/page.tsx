import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ParceladasView } from "@/components/parceladas/parceladas-view";
import { hojeISO } from "@/lib/datas";
import { cartoesDoDespezzas } from "@/lib/faturas/despezzas";
import { comprasParceladasDoUsuario } from "@/lib/parceladas/queries";
import { requireUser } from "@/lib/session";

export default function ParceladasPage() {
  return (
    <>
      <PageHeader titulo="Compras parceladas" />
      <main className="flex flex-1 flex-col p-4 md:p-6">
        <Suspense
          fallback={<p className="text-muted-foreground">Carregando…</p>}
        >
          <Conteudo />
        </Suspense>
      </main>
    </>
  );
}

async function Conteudo() {
  const user = await requireUser();
  const [compras, cartoes] = await Promise.all([
    comprasParceladasDoUsuario(user.id),
    cartoesDoDespezzas(user.id),
  ]);
  return (
    <ParceladasView
      compras={compras}
      cartoes={cartoes.map(({ id, nome, banco }) => ({ id, nome, banco }))}
      hoje={hojeISO()}
    />
  );
}
