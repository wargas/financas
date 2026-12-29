import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Esqueleto do conteúdo de uma página enquanto os dados carregam, no formato
 * dela: uma fileira de cards, um gráfico, uma lista de linhas e/ou uma tabela,
 * nessa ordem. Sem `main`, só os blocos (para quando a página já tem o seu).
 */
export function EsqueletoPagina({
  cards = 0,
  grafico = false,
  linhas = 0,
  tabela = false,
  barra = false,
  main = true,
  rotulo = "Carregando",
}: {
  /** Quantos cards de resumo no topo. */
  cards?: number;
  /** Um bloco de gráfico. */
  grafico?: boolean;
  /** Quantas linhas de lista (lançamentos, movimentos…). */
  linhas?: number;
  /** Um bloco grande de tabela (planejamento, relatórios). */
  tabela?: boolean;
  /** Uma barra de filtros/ações antes do conteúdo. */
  barra?: boolean;
  main?: boolean;
  rotulo?: string;
}) {
  const conteudo = (
    <>
      {barra && (
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-56 rounded-md" />
          <Skeleton className="ml-auto h-8 w-24 rounded-md" />
        </div>
      )}
      {cards > 0 && (
        <div
          className={cn(
            "grid grid-cols-2 gap-2 md:gap-3",
            cards >= 4 ? "lg:grid-cols-4" : "sm:grid-cols-3",
          )}
        >
          {Array.from({ length: cards }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      )}
      {grafico && <Skeleton className="h-72 rounded-xl" />}
      {linhas > 0 && (
        <div className="flex flex-col overflow-hidden rounded-xl border">
          {Array.from({ length: linhas }, (_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 border-t px-4 py-3 first:border-t-0"
            >
              <Skeleton className="h-4 w-12 rounded-md" />
              <div className="flex flex-1 flex-col gap-1.5">
                {/* Larguras variadas, para não parecer uma grade. */}
                <Skeleton
                  className={cn(
                    "h-4 rounded-md",
                    ["w-1/2", "w-2/3", "w-2/5", "w-3/5"][i % 4],
                  )}
                />
                <Skeleton className="h-3 w-24 rounded-md" />
              </div>
              <Skeleton className="h-4 w-20 rounded-md" />
            </div>
          ))}
        </div>
      )}
      {tabela && <Skeleton className="h-[28rem] rounded-xl" />}
    </>
  );
  return main ? (
    <main
      className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6"
      aria-busy="true"
      aria-label={rotulo}
    >
      {conteudo}
    </main>
  ) : (
    <div
      className="flex flex-col gap-4 md:gap-6"
      aria-busy="true"
      aria-label={rotulo}
    >
      {conteudo}
    </div>
  );
}
