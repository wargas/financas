"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, RefreshCw } from "lucide-react";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { SincronizarEspelho } from "@/components/espelho/sincronizar-espelho";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { diaValido } from "@financas/core/datas";
import {
  consultarParaCaixa,
  consultarParaLancamentos,
  type FiltrosConsulta,
} from "@/lib/importacao/actions";
import { periodoPadrao } from "@financas/core/importacao/consulta";
import type { ConsultaImportacao } from "@financas/core/importacao/tipos";
import { ConciliarCaixaView } from "./conciliar-caixa-view";
import { FiltrosImportacao } from "./filtros-importacao";
import { ImportarView } from "./importar-view";

export type ModoConciliacao = "lancamentos" | "caixa";

/** `?conciliar=1` ou `?conciliar=<de>_<ate>` abre a conciliação ao carregar a página. */
export const PARAM_CONCILIAR = "conciliar";

type Lancamentos = Awaited<ReturnType<typeof consultarParaLancamentos>>;
type Caixa = Awaited<ReturnType<typeof consultarParaCaixa>>;
type Dados =
  { modo: "lancamentos"; r: Lancamentos } | { modo: "caixa"; r: Caixa };

const TEXTOS: Record<ModoConciliacao, string> = {
  lancamentos:
    "Transações do Despezzas que ainda não estão nos lançamentos: importe como despesa ou receita, com a categoria do app, ou concilie com o que já foi lançado à mão.",
  caixa:
    "Movimentações das contas no Despezzas (pagamentos de fatura, transferências, Pix…) para o fluxo de caixa, sem virar despesa nem receita. O que já está no caixa é vinculado em vez de repetido.",
};

/** Filtros iniciais: o período do link, se houver, senão os últimos dias. */
function filtrosIniciais(
  modo: ModoConciliacao,
  param: string | null,
): FiltrosConsulta {
  const [de, ate] = (param ?? "").split("_").map((d) => diaValido(d));
  const periodo = de && ate ? { de, ate } : periodoPadrao();
  // No caixa, o padrão são as contas: compra no cartão só sai do caixa na fatura.
  return { ...periodo, tipo: modo === "caixa" ? "conta" : null };
}

/** Botão "Conciliar com Despezzas" e o painel com a conciliação da tela. */
export function ConciliarDespezzas({
  modo,
  compacto = false,
}: {
  modo: ModoConciliacao;
  /** Botão secundário discreto (só "Despezzas"), para telas com outra ação principal. */
  compacto?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const param = searchParams.get(PARAM_CONCILIAR);
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<Dados | null>(null);
  // Cada busca remonta a lista (seleção e edições recomeçam).
  const [versao, setVersao] = useState(0);
  const [filtros, setFiltros] = useState<FiltrosConsulta>(() =>
    filtrosIniciais(modo, null),
  );
  const [carregando, startTransition] = useTransition();

  function buscar(f: FiltrosConsulta) {
    setFiltros(f);
    startTransition(async () => {
      const d: Dados =
        modo === "caixa"
          ? { modo, r: await consultarParaCaixa(f) }
          : { modo, r: await consultarParaLancamentos(f) };
      setDados(d);
      setVersao((v) => v + 1);
    });
  }

  function abrir(f = filtros) {
    setAberto(true);
    buscar(f);
  }

  // Aberto por link (ex.: aviso de lançamentos novos no menu).
  useEffect(() => {
    if (param == null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre pelo link uma vez
    abrir(filtrosIniciais(modo, param));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  function fechar() {
    setAberto(false);
    if (param == null) return;
    const sp = new URLSearchParams(searchParams);
    sp.delete(PARAM_CONCILIAR);
    router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
  }

  const r = dados?.r;
  const consultado = r?.ok ? r.dados : null;
  const consulta: ConsultaImportacao = consultado?.consulta ?? {
    de: filtros.de,
    ate: filtros.ate,
    busca: filtros.busca ?? null,
    origem: filtros.origem ?? null,
    tipoOrigem:
      filtros.tipo === "conta" || filtros.tipo === "cartao"
        ? filtros.tipo
        : null,
  };

  let conteudo: React.ReactNode = null;
  if (!r)
    conteudo = (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Consultando o Despezzas…
      </p>
    );
  else if (!r.ok) conteudo = <p className="text-destructive">{r.erro}</p>;
  else if (r.dados.estado === "sem_credenciais")
    conteudo = <AvisoSemCredenciais />;
  else if (r.dados.estado === "erro")
    conteudo = (
      <p className="text-destructive">
        Não foi possível consultar o Despezzas: {r.dados.mensagem}
      </p>
    );
  else if (dados.modo === "lancamentos" && dados.r.ok) {
    const { categorias } = dados.r.dados;
    conteudo =
      categorias.length === 0 ? (
        <p className="text-muted-foreground">
          Cada lançamento importado precisa de uma categoria do app.{" "}
          <Link href="/categorias" className="underline underline-offset-2">
            Cadastre suas categorias primeiro
          </Link>
          .
        </p>
      ) : (
        dados.r.dados.estado === "ok" && (
          <ImportarView
            key={versao}
            consulta={consulta}
            itens={dados.r.dados.itens}
            categorias={categorias}
            onImportado={() => buscar(filtros)}
          />
        )
      );
  } else if (
    dados.modo === "caixa" &&
    dados.r.ok &&
    dados.r.dados.estado === "ok"
  )
    conteudo = (
      <ConciliarCaixaView
        key={versao}
        consulta={consulta}
        filtros={filtros}
        itens={dados.r.dados.itens}
        onAtualizar={() => buscar(filtros)}
      />
    );

  const origens =
    consultado && consultado.estado === "ok" ? consultado.origens : null;

  return (
    <>
      <Button
        variant={compacto ? "ghost" : "outline"}
        size="sm"
        onClick={() => abrir()}
        title="Conciliar com o Despezzas"
      >
        <RefreshCw />
        {compacto ? "Despezzas" : "Conciliar com Despezzas"}
      </Button>
      <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
        <DialogContent className="flex h-[calc(100svh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-4 p-4 sm:max-w-[min(100vw-2rem,1600px)] sm:p-6">
          <DialogHeader className="pr-10">
            <DialogTitle>
              Conciliar com o Despezzas ·{" "}
              {modo === "caixa" ? "Fluxo de caixa" : "Lançamentos"}
            </DialogTitle>
            <DialogDescription>{TEXTOS[modo]}</DialogDescription>
            {/* Os dados vêm do espelho; sincronizar traz o que mudou agora no Despezzas. */}
            {!(r?.ok && r.dados.estado === "sem_credenciais") && (
              <SincronizarEspelho
                className="mt-1"
                onSincronizado={() => buscar(filtros)}
              />
            )}
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            <FiltrosImportacao
              // Os campos recomeçam a cada consulta feita.
              key={JSON.stringify(consulta)}
              consulta={consulta}
              origens={origens}
              carregando={carregando}
              onBuscar={buscar}
            >
              {conteudo}
            </FiltrosImportacao>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
