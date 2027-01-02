import { AtualizarDados } from "@/components/atualizar-dados";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function PageHeader({
  titulo,
  atualizar = false,
  inicio,
  children,
}: {
  /** Texto, ou um controle no lugar do título (ex.: o seletor de cartão). */
  titulo: React.ReactNode;
  /** Mostra, ao lado do título, o botão que busca de novo os dados da página. */
  atualizar?: boolean;
  /** Controles logo depois do título (ex.: o período da tela). */
  inicio?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex min-h-14 shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b bg-background px-4 py-2 md:h-14 md:flex-nowrap md:py-0">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-vertical:h-4 data-vertical:self-center" />
      <h1 className="text-base font-semibold">{titulo}</h1>
      {atualizar && <AtualizarDados className="-ml-1" />}
      {inicio && (
        <div className="flex items-center gap-2 max-md:order-last max-md:w-full max-md:flex-wrap md:ml-2">
          {inicio}
        </div>
      )}
      {/* No celular os controles descem para uma segunda linha, ocupando a largura toda. */}
      <div className="ml-auto flex items-center gap-2 empty:hidden max-md:w-full max-md:flex-wrap max-md:justify-between">
        {children}
      </div>
    </header>
  );
}
