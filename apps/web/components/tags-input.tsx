"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { chaveTag, normalizarTags, TAG_MAX_CARACTERES, TAGS_POR_LANCAMENTO } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

/**
 * Campo de tags: Enter, vírgula ou sair do campo adiciona; Backspace no campo vazio
 * remove a última. Sugere as tags já usadas.
 */
export function TagsInput({
  id,
  value,
  onChange,
  sugestoes = [],
  className,
}: {
  id?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  sugestoes?: string[];
  className?: string;
}) {
  const listaId = useId();
  const [texto, setTexto] = useState("");
  const cheio = value.length >= TAGS_POR_LANCAMENTO;
  const usadas = new Set(value.map(chaveTag));
  const disponiveis = sugestoes.filter((s) => !usadas.has(chaveTag(s)));

  function adicionar(bruto: string) {
    const novas = bruto.split(",");
    // Usa a grafia já existente quando a tag digitada só difere em maiúsculas/acentos.
    const existente = new Map(sugestoes.map((s) => [chaveTag(s), s]));
    const proximas = normalizarTags([...value, ...novas.map((n) => existente.get(chaveTag(n.trim())) ?? n)]);
    onChange(proximas.slice(0, TAGS_POR_LANCAMENTO));
    setTexto("");
  }

  function remover(tag: string) {
    onChange(value.filter((t) => t !== tag));
  }

  return (
    <div
      className={cn(
        "flex min-h-9 w-full flex-wrap items-center gap-1 rounded-2xl border border-transparent bg-input/50 px-2 py-1 text-sm transition-[color,box-shadow] duration-200 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        className,
      )}
    >
      {value.map((t) => (
        <Badge key={t} variant="secondary" className="gap-0.5 pr-0.5 font-normal">
          {t}
          <button
            type="button"
            onClick={() => remover(t)}
            className="rounded-full p-0.5 hover:bg-foreground/10"
            aria-label={`Remover tag ${t}`}
          >
            <X />
          </button>
        </Badge>
      ))}
      <input
        id={id}
        list={listaId}
        value={texto}
        disabled={cheio}
        maxLength={TAG_MAX_CARACTERES}
        placeholder={cheio ? `Máximo de ${TAGS_POR_LANCAMENTO} tags` : value.length ? "" : "Ex.: viagem, reembolsável"}
        className="min-w-24 flex-1 bg-transparent py-0.5 outline-none placeholder:text-muted-foreground"
        onChange={(e) => {
          const v = e.target.value;
          // Escolha na lista de sugestões chega como substituição do texto inteiro.
          const escolha =
            !(e.nativeEvent instanceof InputEvent) || e.nativeEvent.inputType === "insertReplacementText";
          if (v.includes(",") || (escolha && disponiveis.includes(v))) adicionar(v);
          else setTexto(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && texto.trim()) {
            e.preventDefault(); // não envia o formulário
            adicionar(texto);
          } else if (e.key === "Backspace" && !texto && value.length) {
            remover(value.at(-1)!);
          }
        }}
        onBlur={() => texto.trim() && adicionar(texto)}
      />
      <datalist id={listaId}>
        {disponiveis.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}
