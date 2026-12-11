import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Navegação anterior/próximo para mês ou ano, via query string. */
export function PeriodoNav({
  rotulo,
  rotuloCurto,
  anterior,
  proximo,
  scroll = true,
}: {
  rotulo: string;
  /** Versão curta para o celular (ex.: "dez/2026"). */
  rotuloCurto?: string;
  /** false: troca o período sem rolar a página até o topo. */
  scroll?: boolean;
  anterior: string;
  proximo: string;
}) {
  const estilo = buttonVariants({ variant: "outline", size: "icon-sm" });
  return (
    <div className="flex items-center gap-1">
      <Link href={anterior} scroll={scroll} className={estilo} aria-label="Período anterior">
        <ChevronLeft />
      </Link>
      <span className="min-w-20 text-center text-sm font-medium tabular-nums md:min-w-36">
        {rotuloCurto ? (
          <>
            <span className="md:hidden">{rotuloCurto}</span>
            <span className="max-md:hidden">{rotulo}</span>
          </>
        ) : (
          rotulo
        )}
      </span>
      <Link href={proximo} scroll={scroll} className={estilo} aria-label="Próximo período">
        <ChevronRight />
      </Link>
    </div>
  );
}
