import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/** Aviso nas telas que dependem do Despezzas quando o usuário não tem credenciais. */
export function AvisoSemCredenciais() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Conecte sua conta do Despezzas</CardTitle>
        <CardDescription>
          Para importar lançamentos e ver contas e faturas, cadastre o token e o
          secret da API do Despezzas nas configurações.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button nativeButton={false} render={<Link href="/configuracoes" />}>
          <KeyRound /> Ir para Configurações
        </Button>
      </CardFooter>
    </Card>
  );
}
