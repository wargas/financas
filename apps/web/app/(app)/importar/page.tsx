import { redirect } from "next/navigation";
import { lerConsulta } from "@financas/core/importacao/consulta";

/**
 * A importação virou a conciliação com o Despezzas, num painel nos lançamentos
 * (e no fluxo de caixa). Links antigos abrem o painel no mesmo período.
 */
/** Só redireciona: não há o que mostrar antes de ler o período. */
export const instant = false;

export default async function ImportarPage({
  searchParams,
}: PageProps<"/importar">) {
  const { de, ate } = lerConsulta(await searchParams);
  redirect(`/lancamentos?conciliar=${de}_${ate}`);
}
