"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  lerMes,
} from "@/lib/datas";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import type { Parcela } from "@/lib/parceladas/calculo";
import type { CompraParcelada } from "@/lib/parceladas/tipos";

// Parcelas do mês no azul do relatório do cartão; o restante, em tinta neutra.
const config = {
  total: {
    label: "Parcelas do mês",
    theme: { light: "#257de0", dark: "#338ced" },
  },
  restante: {
    label: "Restante acumulado",
    theme: { light: "#3d3d3d", dark: "#c2c2c2" },
  },
} satisfies ChartConfig;

/** No tooltip, as maiores compras do mês; o resto vira "outras". */
const MAX_NO_TOOLTIP = 6;

type ItemMes = {
  compraId: number;
  descricao: string;
  numero: number;
  quantidade: number;
  valor: number;
};
type PontoMes = {
  mes: string;
  rotulo: string;
  total: number;
  /** Soma das parcelas deste mês em diante (inclui o mês). */
  restante: number;
  itens: ItemMes[];
};

const rotuloCurto = (mes: string) => {
  const [nome, ano] = formatarCompetencia(mes).split("/");
  return `${nome}/${ano.slice(2)}`;
};

/**
 * Parcelas na fatura de cada mês e o restante acumulado (do mês em diante), do
 * mês atual até a última parcela.
 */
export function ParcelasPorMes({
  compras,
  mesAtual,
}: {
  compras: { c: CompraParcelada; parcelas: Parcela[] }[];
  mesAtual: string;
}) {
  const celular = useIsMobile();
  const porMes = new Map<string, ItemMes[]>();
  for (const { c, parcelas } of compras)
    for (const p of parcelas) {
      // Só o que falta pagar: parcelas passadas ou marcadas como pagas saem.
      if (p.mes < mesAtual || p.marcada) continue;
      const lista = porMes.get(p.mes) ?? [];
      lista.push({
        compraId: c.id,
        descricao: c.descricao,
        numero: p.numero,
        quantidade: c.quantidade,
        valor: c.valorParcela,
      });
      porMes.set(p.mes, lista);
    }
  const ultimo = [...porMes.keys()].sort().at(-1);

  const pontos: PontoMes[] = [];
  if (ultimo)
    for (
      let am = lerMes(mesAtual);
      chaveMes(am) <= ultimo;
      am = deslocarMes(am, 1)
    ) {
      const mes = chaveMes(am);
      const itens = (porMes.get(mes) ?? []).sort(
        (a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao),
      );
      pontos.push({
        mes,
        rotulo: rotuloCurto(mes),
        total: itens.reduce((s, i) => s + i.valor, 0),
        restante: 0,
        itens,
      });
    }
  // Restante acumulado: soma de trás para a frente.
  for (let i = pontos.length - 1, acc = 0; i >= 0; i--) {
    acc += pontos[i].total;
    pontos[i].restante = acc;
  }

  const linhaLegenda = (
    chave: "total" | "restante",
    rotulo: string,
    valor: number,
  ) => (
    <div className="flex items-center justify-between gap-4 tabular-nums">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <span
          className={
            chave === "total"
              ? "size-2.5 rounded-[2px] bg-(--color-total)"
              : "h-0.5 w-2.5 rounded-full bg-(--color-restante)"
          }
          aria-hidden
        />
        {rotulo}
      </span>
      <span className="font-medium">{formatarBRL(valor)}</span>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Parcelas por mês</CardTitle>
        <CardDescription>
          {pontos.length
            ? `Parcelas a pagar na fatura de cada mês e o restante a partir dele, de ${formatarCompetencia(mesAtual)} a ${formatarCompetencia(ultimo!)}.`
            : "Nenhuma parcela a pagar deste mês em diante."}
        </CardDescription>
      </CardHeader>
      {pontos.length > 0 && (
        <CardContent className="grid gap-6">
          <ChartContainer
            key={pontos.map((p) => `${p.mes}:${p.total}`).join()}
            config={config}
            className="aspect-auto h-72 w-full"
          >
            <ComposedChart
              data={pontos}
              margin={{ left: 4, right: 12, top: 8 }}
              barCategoryGap="22%"
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="rotulo"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                interval="preserveStartEnd"
                minTickGap={celular ? 8 : 4}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={76}
                tickFormatter={(v: number) => formatarBRLCompacto(v)}
              />
              <ChartTooltip
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                content={({ active, payload }) => {
                  const p = active
                    ? (payload?.[0]?.payload as PontoMes | undefined)
                    : null;
                  if (!p) return null;
                  const visiveis = p.itens.slice(0, MAX_NO_TOOLTIP);
                  const resto = p.itens.slice(MAX_NO_TOOLTIP);
                  return (
                    <div className="grid min-w-52 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                      <span className="font-medium">
                        {formatarCompetencia(p.mes)}
                      </span>
                      {linhaLegenda("total", "Parcelas do mês", p.total)}
                      {visiveis.map((i) => (
                        <div
                          key={`${i.compraId}:${i.numero}`}
                          className="flex justify-between gap-4 pl-4 tabular-nums"
                        >
                          <span className="max-w-44 truncate text-muted-foreground">
                            {i.descricao} {i.numero}/{i.quantidade}
                          </span>
                          <span>{formatarBRL(i.valor)}</span>
                        </div>
                      ))}
                      {resto.length > 0 && (
                        <div className="flex justify-between gap-4 pl-4 tabular-nums">
                          <span className="text-muted-foreground">
                            +{resto.length}{" "}
                            {resto.length === 1 ? "outra" : "outras"}
                          </span>
                          <span>
                            {formatarBRL(
                              resto.reduce((s, i) => s + i.valor, 0),
                            )}
                          </span>
                        </div>
                      )}
                      <div className="mt-1 border-t pt-1">
                        {linhaLegenda(
                          "restante",
                          "Restante acumulado",
                          p.restante,
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="total"
                fill="var(--color-total)"
                radius={[4, 4, 0, 0]}
                maxBarSize={40}
                isAnimationActive={false}
              />
              <Line
                dataKey="restante"
                type="linear"
                stroke="var(--color-restante)"
                strokeWidth={2}
                dot={{
                  r: 4,
                  fill: "var(--color-restante)",
                  stroke: "var(--background)",
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 5,
                  stroke: "var(--background)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
              <ChartLegend content={<ChartLegendContent />} itemSorter={null} />
            </ComposedChart>
          </ChartContainer>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mês</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Parcelas
                </TableHead>
                <TableHead className="text-right">Total do mês</TableHead>
                <TableHead className="text-right">Restante</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pontos.map((p) => (
                <TableRow key={p.mes}>
                  <TableCell className="tabular-nums">
                    {formatarCompetencia(p.mes)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {p.itens.length || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatarBRL(p.total)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatarBRL(p.restante)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      )}
    </Card>
  );
}
