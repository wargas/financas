import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Navegação anterior/próximo para mês ou ano, via query string. */
export function PeriodoNav({
  rotulo,
  anterior,
  proximo,
}: {
  rotulo: string;
  anterior: string;
  proximo: string;
}) {
  const estilo = buttonVariants({ variant: "outline", size: "icon-sm" });
  return (
    <div className="flex items-center gap-1">
      <Link href={anterior} className={estilo} aria-label="Período anterior">
        <ChevronLeft />
      </Link>
      <span className="min-w-36 text-center text-sm font-medium tabular-nums">{rotulo}</span>
      <Link href={proximo} className={estilo} aria-label="Próximo período">
        <ChevronRight />
      </Link>
    </div>
  );
}
