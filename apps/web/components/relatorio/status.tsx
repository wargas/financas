import { CircleCheck, CircleDashed, CircleX, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Status } from "@financas/core/relatorio/tipos";

// Cores de status reservadas (nunca usadas como cor de série); sempre com ícone + rótulo.
export const STATUS: Record<Status, { rotulo: string; icone: typeof CircleCheck; cor: string }> = {
  dentro: { rotulo: "Dentro da meta", icone: CircleCheck, cor: "text-[#0aac23]" },
  atencao: { rotulo: "Até 10% fora", icone: TriangleAlert, cor: "text-[#fbb315]" },
  fora: { rotulo: "Fora da meta", icone: CircleX, cor: "text-[#dc3c3d]" },
  sem_meta: { rotulo: "Sem meta", icone: CircleDashed, cor: "text-muted-foreground" },
};

export function StatusIcone({ status, className }: { status: Status; className?: string }) {
  const { icone: Icone, cor, rotulo } = STATUS[status];
  return <Icone aria-label={rotulo} className={cn("size-3.5 shrink-0", cor, className)} />;
}

export function LegendaStatus() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {(Object.keys(STATUS) as Status[]).map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <StatusIcone status={s} />
          {STATUS[s].rotulo}
        </li>
      ))}
    </ul>
  );
}
