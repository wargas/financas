"use client";

import { useState } from "react";
import {
  LinhasPorMes,
  SeletorVisao,
  type SerieMensal,
} from "@/components/graficos/linhas-por-mes";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type SerieCartao = SerieMensal;

type Visao = "agrupados" | "cartoes";

/** Cartão do gráfico, com a escolha entre o total do mês e uma linha por cartão. */
export function FaturasGrafico({
  series,
  ano,
}: {
  series: SerieCartao[];
  ano: number;
}) {
  const [visao, setVisao] = useState<Visao>("agrupados");
  // Com um cartão só, o total é a própria linha do cartão.
  const modo = series.length > 1 && visao === "agrupados" ? "total" : "series";
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Faturas por mês de vencimento · {ano}</CardTitle>
          <CardDescription>
            {modo === "total"
              ? "Soma de todos os cartões em cada mês."
              : "Uma linha por cartão. Meses sem fatura ficam em branco."}
          </CardDescription>
        </div>
        {series.length > 1 && (
          <SeletorVisao
            valor={visao}
            onChange={setVisao}
            opcoes={[
              ["agrupados", "Agrupados"],
              ["cartoes", "Por cartão"],
            ]}
          />
        )}
      </CardHeader>
      <CardContent>
        <LinhasPorMes
          series={series}
          modo={modo}
          rotuloOutros={(n) => `Outros ${n} cartões`}
        />
      </CardContent>
    </Card>
  );
}
