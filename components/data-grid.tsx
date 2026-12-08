"use client";

import { AllCommunityModule, colorSchemeVariable, ModuleRegistry, themeQuartz } from "ag-grid-community";
import { AgGridReact, type AgGridReactProps } from "ag-grid-react";
import { cn } from "@/lib/utils";

ModuleRegistry.registerModules([AllCommunityModule]);

// Cores vindas das variáveis do tema (claro/escuro); o modo segue `data-ag-theme-mode` no <html>.
const tema = themeQuartz.withPart(colorSchemeVariable).withParams({
  backgroundColor: "var(--card)",
  foregroundColor: "var(--card-foreground)",
  borderColor: "var(--border)",
  accentColor: "var(--primary)",
  fontFamily: "inherit",
  headerFontWeight: 600,
  wrapperBorderRadius: 10,
});

export function DataGrid<T>({
  className,
  ref,
  ...props
}: AgGridReactProps<T> & { className?: string; ref?: React.Ref<AgGridReact<T>> }) {
  return (
    <div className={cn("h-[500px] w-full", className)}>
      <AgGridReact<T> ref={ref} theme={tema} {...props} />
    </div>
  );
}
