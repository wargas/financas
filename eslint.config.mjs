import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // O app Next fica em apps/web (o eslint roda da raiz do monorepo).
  { settings: { next: { rootDir: "apps/web/" }, react: { version: "19.3" } } },
  // O core e o sincronizador rodam sem o Next (a imagem do sincronizador nem o
  // instala): nada de Next, React, better-auth nem do código do app.
  {
    files: ["packages/core/**", "apps/sincronizador/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "@next/*", "react", "react/*", "react-dom", "better-auth", "better-auth/*", "@better-auth/*", "@/*", "@financas/web", "@financas/web/*"],
              message: "O core e o sincronizador rodam sem o Next; deixe isso no apps/web.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/next-env.d.ts",
    "packages/core/drizzle/**",
  ]),
]);

export default eslintConfig;
