// Usado no build da imagem: deixa no package.json só as dependências do serviço
// do espelho (o resto do app — Next, React, UI — não é necessário aqui).
import { readFileSync, writeFileSync } from "node:fs";

const USADAS = ["axios", "drizzle-orm", "mysql2", "server-only", "zod"];

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
pkg.dependencies = Object.fromEntries(
  USADAS.map((d) => {
    const versao = pkg.dependencies[d];
    if (!versao) throw new Error(`Dependência ausente no package.json: ${d}`);
    return [d, versao];
  }),
);
delete pkg.devDependencies;
writeFileSync("package.json", JSON.stringify(pkg, null, 2));
