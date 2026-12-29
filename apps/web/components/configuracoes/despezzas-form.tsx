"use client";

import { useState, useTransition } from "react";
import { CircleCheck, KeyRound, Loader2, Trash2 } from "lucide-react";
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
import {
  removerCredencialDespezzas,
  salvarCredencialDespezzas,
} from "@/lib/configuracoes/actions";
import type { CredencialDespezzas } from "@financas/core/configuracoes/despezzas";

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

/** Credenciais da API do Despezzas do usuário: situação, cadastro e remoção. */
export function DespezzasForm({
  credencial,
}: {
  credencial: CredencialDespezzas | null;
}) {
  // Com credenciais salvas, o formulário só aparece para trocá-las.
  const [editando, setEditando] = useState(!credencial);
  const [token, setToken] = useState("");
  const [secret, setSecret] = useState("");
  const [salvando, startSalvar] = useTransition();
  const [removendo, startRemover] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startSalvar(async () => {
      const r = await salvarCredencialDespezzas({ token, secret });
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Credenciais do Despezzas salvas", {
        description: r.dados.conta ? `Conta: ${r.dados.conta}` : undefined,
      });
      setToken("");
      setSecret("");
      setEditando(false);
    });
  }

  function remover() {
    if (
      !confirm(
        "Remover as credenciais do Despezzas? A importação, as contas e as faturas deixam de funcionar até você cadastrá-las de novo.",
      )
    )
      return;
    startRemover(async () => {
      const r = await removerCredencialDespezzas();
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Credenciais removidas");
      setEditando(true);
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" /> Despezzas
        </CardTitle>
        <CardDescription>
          Token e secret da API do Despezzas, usados na importação, nas contas e
          nas faturas. Cada usuário usa as próprias credenciais; elas ficam
          guardadas cifradas e não são mostradas de novo.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {credencial ? (
          <div className="flex items-start gap-3 rounded-xl bg-muted/60 p-3 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="grid gap-0.5">
              <span className="font-medium">
                {credencial.conta ?? "Credenciais cadastradas"}
              </span>
              <span className="text-xs text-muted-foreground">
                Token terminado em {credencial.tokenFinal} · salvo em{" "}
                {dataHora.format(new Date(credencial.atualizadoEm))}
              </span>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            Nenhuma credencial cadastrada. Gere um token e um secret no
            Despezzas e informe abaixo.
          </p>
        )}

        {editando && (
          <form id="form-despezzas" onSubmit={salvar} className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="despezzas-token">Token</Label>
              <Input
                id="despezzas-token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="dpz_tk_…"
                autoComplete="off"
                spellCheck={false}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="despezzas-secret">Secret</Label>
              <Input
                id="despezzas-secret"
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="dpz_sk_…"
                autoComplete="new-password"
                required
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Ao salvar, as credenciais são conferidas no Despezzas.
            </p>
          </form>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {editando ? (
          <>
            <Button type="submit" form="form-despezzas" disabled={salvando}>
              {salvando && <Loader2 className="animate-spin" />}
              Conferir e salvar
            </Button>
            {credencial && (
              <Button variant="ghost" onClick={() => setEditando(false)}>
                Cancelar
              </Button>
            )}
          </>
        ) : (
          <Button variant="outline" onClick={() => setEditando(true)}>
            Trocar credenciais
          </Button>
        )}
        {credencial && (
          <Button
            variant="ghost"
            className="ml-auto text-destructive"
            disabled={removendo}
            onClick={remover}
          >
            {removendo ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Remover
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
