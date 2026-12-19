"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DateRange } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  atalhosPeriodo,
  deslocarPeriodo,
  rotuloCurtoPeriodo,
  rotuloPeriodo,
  urlPeriodo,
  type Periodo,
} from "@/lib/caixa/periodo";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/** "YYYY-MM-DD" ↔ Date no fuso local (o calendário trabalha com o dia local). */
const paraData = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
};
const paraISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Intervalo de datas do fluxo de caixa: um calendário de intervalo com atalhos
 * (semana, mês, seis meses, ano) e as setas para o período anterior ou seguinte.
 */
export function FiltroPeriodo({ periodo }: { periodo: Periodo }) {
  const router = useRouter();
  const [navegando, startNavegar] = useTransition();
  const [aberto, setAberto] = useState(false);
  // Seleção em andamento no calendário: só vale ao escolher as duas pontas.
  const [selecao, setSelecao] = useState<DateRange | undefined>();
  // Mês mostrado no calendário (controlado, para os atalhos levarem até o período).
  const [mesVisivel, setMesVisivel] = useState(() => paraData(periodo.de));

  function abrir(abrindo: boolean) {
    setAberto(abrindo);
    if (abrindo) {
      setSelecao({ from: paraData(periodo.de), to: paraData(periodo.ate) });
      setMesVisivel(paraData(periodo.de));
    }
  }

  function aplicar(p: Periodo) {
    setAberto(false);
    startNavegar(() => router.push(urlPeriodo(p), { scroll: false }));
  }

  // Clique com um intervalo completo recomeça a seleção (resetOnSelect): o 1º
  // clique marca o início e o 2º, o fim, que aplica o filtro.
  function selecionar(range: DateRange | undefined) {
    setSelecao(range);
    if (range?.from && range.to && selecao?.from && !selecao.to)
      aplicar({ de: paraISO(range.from), ate: paraISO(range.to) });
  }

  // No celular, um mês só cabe na tela.
  const celular = useIsMobile();
  const atalhos = atalhosPeriodo();
  const seta = buttonVariants({ variant: "outline", size: "icon-sm" });

  return (
    <div className="flex items-center gap-1 max-md:w-full">
      <Link
        href={urlPeriodo(deslocarPeriodo(periodo, -1))}
        scroll={false}
        className={seta}
        aria-label="Período anterior"
      >
        <ChevronLeft />
      </Link>
      <Popover open={aberto} onOpenChange={abrir}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 font-medium tabular-nums max-md:flex-1 md:min-w-48"
              aria-label={`Período: ${rotuloPeriodo(periodo)}. Escolher datas`}
            >
              {navegando ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CalendarRange className="opacity-60" />
              )}
              <span className="md:hidden">{rotuloCurtoPeriodo(periodo)}</span>
              <span className="max-md:hidden">{rotuloPeriodo(periodo)}</span>
            </Button>
          }
        />
        <PopoverContent
          align="end"
          className="w-auto max-w-[calc(100vw-1rem)] flex-row gap-0 p-0 max-sm:flex-col"
        >
          <div
            className="flex flex-col gap-1 border-r p-3 max-sm:grid max-sm:grid-cols-2 max-sm:border-r-0 max-sm:border-b"
            role="group"
            aria-label="Atalhos"
          >
            {atalhos.map((a) => {
              const ativo =
                a.periodo.de === periodo.de && a.periodo.ate === periodo.ate;
              return (
                <Button
                  key={a.rotulo}
                  variant="ghost"
                  size="sm"
                  aria-pressed={ativo}
                  className={cn(
                    "justify-start",
                    ativo && "bg-muted font-semibold",
                  )}
                  onClick={() => aplicar(a.periodo)}
                >
                  {a.rotulo}
                </Button>
              );
            })}
          </div>
          <Calendar
            mode="range"
            locale={ptBR}
            resetOnSelect
            selected={selecao}
            onSelect={selecionar}
            month={mesVisivel}
            onMonthChange={setMesVisivel}
            numberOfMonths={celular ? 1 : 2}
            // Com dois meses lado a lado, os dias de fora repetiriam a seleção.
            showOutsideDays={celular}
          />
        </PopoverContent>
      </Popover>
      <Link
        href={urlPeriodo(deslocarPeriodo(periodo, 1))}
        scroll={false}
        className={seta}
        aria-label="Próximo período"
      >
        <ChevronRight />
      </Link>
    </div>
  );
}
