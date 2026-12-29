"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  LinhasPorMes,
  SeletorVisao,
} from "@/components/graficos/linhas-por-mes";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { anosDoEmprestimo, saldoPorMes } from "@financas/core/emprestimos/calculo";
import type { Emprestimo } from "@financas/core/emprestimos/tipos";

type Visao = "consolidado" | "emprestimos";

/**
 * Evolução do saldo devedor no ano, mês a mês: o total dos empréstimos ou uma
 * linha por empréstimo. Escolha do ano dentro do próprio cartão.
 */
export function EmprestimosGrafico({
  emprestimos,
  hoje,
}: {
  emprestimos: Emprestimo[];
  /** "YYYY-MM-DD" */
  hoje: string;
}) {
  const dados = emprestimos.map((e) => ({
    ...e,
    taxa: e.taxaPercentual / 100,
  }));
  const comData = dados.filter((e) => e.primeiraParcela);
  const semData = dados.length - comData.length;
  const periodos = comData.map((e) => anosDoEmprestimo(e)!);
  const atual = Number(hoje.slice(0, 4));
  const de = Math.min(atual, ...periodos.map((p) => p.de));
  const ate = Math.max(atual, ...periodos.map((p) => p.ate));

  const [ano, setAno] = useState(atual);
  const [visao, setVisao] = useState<Visao>("consolidado");

  // Todos os empréstimos com data entram, mesmo sem saldo no ano: a cor de cada
  // um não muda ao trocar de ano.
  const series = comData.map((e) => ({
    id: String(e.id),
    nome: e.descricao,
    valores: saldoPorMes(e, ano),
  }));
  const noAno = series.filter((s) => s.valores.some((v) => v != null));
  const modo = noAno.length > 1 && visao === "consolidado" ? "total" : "series";

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Saldo devedor no fim de cada mês</CardTitle>
          <CardDescription>
            {modo === "total"
              ? "Soma dos empréstimos, pela tabela de cada contrato."
              : "Uma linha por empréstimo, pela tabela do contrato. Em branco antes da contratação e depois da quitação."}
            {semData > 0 &&
              ` Fora do gráfico: ${semData === 1 ? "1 empréstimo" : `${semData} empréstimos`} sem o vencimento da 1ª parcela.`}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {noAno.length > 1 && (
            <SeletorVisao
              valor={visao}
              onChange={setVisao}
              opcoes={[
                ["consolidado", "Consolidado"],
                ["emprestimos", "Por empréstimo"],
              ]}
            />
          )}
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Ano anterior"
              disabled={ano <= de}
              onClick={() => setAno(ano - 1)}
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-12 text-center text-sm font-medium tabular-nums">
              {ano}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Próximo ano"
              disabled={ano >= ate}
              onClick={() => setAno(ano + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {noAno.length ? (
          <LinhasPorMes
            series={series}
            modo={modo}
            rotuloOutros={(n) => `Outros ${n} empréstimos`}
          />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nenhum empréstimo com saldo devedor em {ano}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
