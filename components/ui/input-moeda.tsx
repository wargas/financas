"use client";

import { useLayoutEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Valor em reais → "R$ 1.234,56" ("" para vazio). */
export const formatarMoedaInput = (v: number | null | undefined) => (v == null ? "" : brl.format(v));

/**
 * Máscara de moeda: os dígitos digitados entram pela direita, em centavos
 * ("5" → R$ 0,05; "50" → R$ 0,50; "500" → R$ 5,00). Sem dígitos → null.
 */
export function valorDeTexto(texto: string): number | null {
  const digitos = texto.replace(/\D/g, "").replace(/^0+/, "").slice(0, 13); // até R$ 99 bilhões
  return digitos ? Number(digitos) / 100 : null;
}

type Props = Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValueChange: (valor: number | null) => void;
};

/** Campo de valor em reais com máscara "R$ 1.234,56". */
export function InputMoeda({ value, onValueChange, className, ref: refExterno, ...props }: Props) {
  const ref = useRef<HTMLInputElement | null>(null);
  const texto = formatarMoedaInput(value);

  // Com a máscara, o cursor fica sempre no fim (onde os dígitos entram).
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement === el) el.setSelectionRange(texto.length, texto.length);
  }, [texto]);

  return (
    <Input
      {...props}
      ref={(el) => {
        ref.current = el;
        if (typeof refExterno === "function") refExterno(el);
        else if (refExterno) refExterno.current = el;
      }}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={props.placeholder ?? "R$ 0,00"}
      className={cn("tabular-nums", className)}
      value={texto}
      onChange={(e) => onValueChange(valorDeTexto(e.target.value))}
      onFocus={(e) => {
        const el = e.currentTarget;
        requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
        props.onFocus?.(e);
      }}
    />
  );
}
