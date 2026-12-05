"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import type { ColDef, ICellRendererParams } from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { criarCategoriasPadrao } from "@/lib/categorias/actions";
import type { CategoriaResumo } from "@/lib/categorias/tipos";
import { formatarBRL } from "@/lib/format";
import { CategoriaSheet, type CategoriaEmEdicao } from "./categoria-sheet";

export function CategoriasView({ categorias, ano }: { categorias: CategoriaResumo[]; ano: number }) {
  const [editando, setEditando] = useState<CategoriaEmEdicao>();
  const [pendente, startTransition] = useTransition();

  const colunas: ColDef<CategoriaResumo>[] = [
    { field: "nome", headerName: "Nome", flex: 1, minWidth: 180 },
    {
      field: "tipo",
      headerName: "Tipo",
      width: 120,
      cellRenderer: (p: ICellRendererParams<CategoriaResumo>) => (
        <Badge variant={p.value === "receita" ? "secondary" : "outline"}>
          {p.value === "receita" ? "Receita" : "Despesa"}
        </Badge>
      ),
    },
    { field: "lancamentos", headerName: "Lançamentos", width: 130, type: "rightAligned" },
    {
      field: "metaAnual",
      headerName: `Meta ${ano}`,
      width: 150,
      type: "rightAligned",
      valueFormatter: (p) => formatarBRL(p.value ?? 0),
    },
    {
      colId: "acoes",
      headerName: "",
      width: 64,
      sortable: false,
      cellRenderer: (p: ICellRendererParams<CategoriaResumo>) => (
        <div className="flex h-full items-center">
          <Button size="icon-sm" variant="ghost" title="Editar" onClick={() => setEditando(p.data)}>
            <Pencil />
          </Button>
        </div>
      ),
    },
  ];

  function criarPadrao() {
    startTransition(async () => {
      const r = await criarCategoriasPadrao();
      if (r.ok) toast.success("Categorias criadas");
      else toast.error(r.erro);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditando({})}>
          <Plus /> Nova categoria
        </Button>
      </div>

      {categorias.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Nenhuma categoria ainda</CardTitle>
            <CardDescription>
              Crie as suas ou comece com um conjunto pronto de receitas e despesas comuns (você
              pode renomear e excluir depois).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" disabled={pendente} onClick={criarPadrao}>
              Criar categorias sugeridas
            </Button>
          </CardContent>
        </Card>
      ) : (
        <DataGrid<CategoriaResumo>
          className="h-[calc(100svh-10rem)]"
          rowData={categorias}
          columnDefs={colunas}
          getRowId={(p) => String(p.data.id)}
          onRowDoubleClicked={(e) => setEditando(e.data)}
        />
      )}

      <CategoriaSheet categoria={editando} onClose={() => setEditando(undefined)} />
    </div>
  );
}
