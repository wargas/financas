"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SeletorPeriodo } from "@/components/seletor-periodo";
import { urlPeriodo, type Periodo } from "@/lib/caixa/periodo";

/** Período do fluxo de caixa: o escolhido vai para a URL (`?de=&ate=`). */
export function FiltroPeriodo({ periodo }: { periodo: Periodo }) {
  const router = useRouter();
  const [navegando, startNavegar] = useTransition();
  return (
    <SeletorPeriodo
      periodo={periodo}
      carregando={navegando}
      onChange={(p) =>
        startNavegar(() => router.push(urlPeriodo(p), { scroll: false }))
      }
    />
  );
}
