"use client";

import { useState, useTransition } from "react";
import { BellRing, CircleCheck, Loader2, Send, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import {
  removerConfigWhatsapp,
  salvarConfigWhatsapp,
  testarWhatsapp,
} from "@/lib/configuracoes/actions";
import type { ConfigWhatsapp } from "@financas/core/configuracoes/whatsapp";

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

/** Notificações pelo WhatsApp: chave da API, destino e quais avisos mandar. */
export function WhatsappForm({ config }: { config: ConfigWhatsapp | null }) {
  const [token, setToken] = useState("");
  const [telefone, setTelefone] = useState(config?.telefone ?? "");
  const [novasTransacoes, setNovasTransacoes] = useState(
    config?.novasTransacoes ?? true,
  );
  const [metasEstouradas, setMetasEstouradas] = useState(
    config?.metasEstouradas ?? true,
  );
  const [faturasVencendo, setFaturasVencendo] = useState(
    config?.faturasVencendo ?? true,
  );
  const [saldoBaixo, setSaldoBaixo] = useState(config?.saldoBaixo ?? true);
  const [assinaturaMudou, setAssinaturaMudou] = useState(
    config?.assinaturaMudou ?? true,
  );
  const [salvando, startSalvar] = useTransition();
  const [testando, startTestar] = useTransition();
  const [removendo, startRemover] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startSalvar(async () => {
      const r = await salvarConfigWhatsapp({
        token: token || undefined,
        telefone,
        novasTransacoes,
        metasEstouradas,
        faturasVencendo,
        saldoBaixo,
        assinaturaMudou,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Notificações do WhatsApp salvas");
      setToken("");
    });
  }

  function testar() {
    startTestar(async () => {
      const r = await testarWhatsapp();
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Mensagem de teste enviada");
    });
  }

  function remover() {
    if (
      !confirm(
        "Remover a configuração do WhatsApp? Os avisos param de ser enviados.",
      )
    )
      return;
    startRemover(async () => {
      const r = await removerConfigWhatsapp();
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Configuração removida");
      setTelefone("");
      setToken("");
      setNovasTransacoes(true);
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-4" /> Notificações pelo WhatsApp
        </CardTitle>
        <CardDescription>
          Avisos enviados pela API de WhatsApp (wa.deltex.com.br). A chave fica
          guardada cifrada e não é mostrada de novo.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {config && (
          <div className="flex items-start gap-3 rounded-xl bg-muted/60 p-3 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="grid gap-0.5">
              <span className="font-medium">
                Enviando para {config.telefone}
              </span>
              <span className="text-xs text-muted-foreground">
                Chave terminada em {config.tokenFinal} · salvo em{" "}
                {dataHora.format(new Date(config.atualizadoEm))}
              </span>
            </div>
          </div>
        )}
        <form id="form-whatsapp" onSubmit={salvar} className="grid gap-3">
          <div className="grid gap-2">
            <Label htmlFor="whatsapp-token">Chave da API</Label>
            <Input
              id="whatsapp-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={
                config
                  ? `Deixe vazio para manter a chave terminada em ${config.tokenFinal}`
                  : "Token do usuário na API"
              }
              autoComplete="new-password"
              required={!config}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="whatsapp-telefone">Enviar para</Label>
            <Input
              id="whatsapp-telefone"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="5581999999999 ou 270398256054301@lid"
              autoComplete="off"
              spellCheck={false}
              required
            />
            <p className="text-xs text-muted-foreground">
              Número com DDI e DDD, só dígitos, ou o ID do WhatsApp (…@lid, ou
              …@g.us para um grupo).
            </p>
          </div>
          <Label className="flex items-center gap-3 font-normal">
            <Switch
              checked={novasTransacoes}
              onCheckedChange={setNovasTransacoes}
            />
            Avisar quando entrarem transações novas no Despezzas
          </Label>
          <Label className="flex items-center gap-3 font-normal">
            <Switch
              checked={metasEstouradas}
              onCheckedChange={setMetasEstouradas}
            />
            Avisar quando uma despesa passar da meta do mês
          </Label>
          <Label className="flex items-center gap-3 font-normal">
            <Switch
              checked={faturasVencendo}
              onCheckedChange={setFaturasVencendo}
            />
            Avisar de fatura do cartão vencendo (ou vencida) sem pagar
          </Label>
          <Label className="flex items-center gap-3 font-normal">
            <Switch checked={saldoBaixo} onCheckedChange={setSaldoBaixo} />
            Avisar quando a projeção do saldo ficar baixa ou negativa
          </Label>
          <Label className="flex items-center gap-3 font-normal">
            <Switch
              checked={assinaturaMudou}
              onCheckedChange={setAssinaturaMudou}
            />
            Avisar quando uma assinatura for cobrada com outro valor
          </Label>
        </form>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button type="submit" form="form-whatsapp" disabled={salvando}>
          {salvando && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
        {config && (
          <Button variant="outline" disabled={testando} onClick={testar}>
            {testando ? <Loader2 className="animate-spin" /> : <Send />}
            Enviar teste
          </Button>
        )}
        {config && (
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
