"use client";

import { useEffect, useRef } from "react";
import type { CustomCellEditorProps } from "ag-grid-react";
import { InputMoeda } from "@/components/ui/input-moeda";

/**
 * Editor de célula do AG Grid com máscara de moeda. Se a edição começou por um
 * dígito digitado, ele vira o primeiro centavo (como num campo de caixa).
 */
export function EditorMoeda(props: CustomCellEditorProps<unknown, number>) {
  const ref = useRef<HTMLInputElement>(null);
  const { eventKey, onValueChange } = props;

  useEffect(() => {
    if (eventKey && /^\d$/.test(eventKey)) onValueChange(Number(eventKey) / 100);
    ref.current?.focus();
    // só ao abrir o editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <InputMoeda
      ref={ref}
      value={props.value ?? null}
      onValueChange={(v) => props.onValueChange(v ?? 0)}
      className="h-full rounded-none border-0 text-right shadow-none focus-visible:ring-0"
    />
  );
}
