"use client";

import { useState, useTransition } from "react";
import { CalendarRange, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { salvarPreferencias } from "@/lib/configuracoes/actions";
import type { Preferencias } from "@financas/core/configuracoes/preferencias";
import { JANELA_CONCILIACAO_MAXIMA } from "@financas/core/importacao/tipos";

/** Intervalo de datas para casar lançamentos com o Despezzas. */
export function PreferenciasForm({
  preferencias,
}: {
  preferencias: Preferencias;
}) {
  const [janela, setJanela] = useState(String(preferencias.janelaConciliacao));
  const [salvando, startSalvar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startSalvar(async () => {
      const r = await salvarPreferencias({ janelaConciliacao: Number(janela) });
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Intervalo de datas salvo");
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarRange className="size-4" /> Conciliação e importação
        </CardTitle>
        <CardDescription>
          Ao importar ou conciliar, um lançamento só é comparado com itens do
          Despezzas de mesmo tipo e valor que estejam até este número de dias
          antes ou depois da data dele. Vale para os lançamentos e para o fluxo
          de caixa.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form id="form-preferencias" onSubmit={salvar} className="grid gap-2">
          <Label htmlFor="janela-conciliacao">Intervalo de datas (dias)</Label>
          <Input
            id="janela-conciliacao"
            type="number"
            inputMode="numeric"
            min={0}
            max={JANELA_CONCILIACAO_MAXIMA}
            step={1}
            value={janela}
            onChange={(e) => setJanela(e.target.value)}
            className="w-32"
            required
          />
          <p className="text-xs text-muted-foreground">
            0 compara só a mesma data; o máximo é {JANELA_CONCILIACAO_MAXIMA}{" "}
            dias.
          </p>
        </form>
      </CardContent>
      <CardFooter>
        <Button type="submit" form="form-preferencias" disabled={salvando}>
          {salvando && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
      </CardFooter>
    </Card>
  );
}
