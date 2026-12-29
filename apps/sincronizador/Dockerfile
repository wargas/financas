# Sincronizador: copia o Despezzas para o espelho e manda os alertas (worker.ts).
# Build a partir da raiz do monorepo:
#   docker build -f apps/sincronizador/Dockerfile -t financas-sincronizador .
FROM oven/bun:1.5.0-slim

WORKDIR /app

# Só as dependências do sincronizador (e do core), nas versões travadas do
# bun.lock. Os package.json de todos os workspaces são necessários para o lockfile.
COPY package.json bun.lock ./
COPY apps/web/package.json ./apps/web/
COPY apps/sincronizador/package.json ./apps/sincronizador/
COPY packages/core/package.json ./packages/core/
RUN bun install --frozen-lockfile --production --ignore-scripts \
    --filter @financas/sincronizador \
  && rm -rf ~/.bun/install/cache

ENV NODE_ENV=production
COPY packages/core ./packages/core
COPY apps/sincronizador ./apps/sincronizador

WORKDIR /app/apps/sincronizador
USER bun
# Saudável se a última rodada terminou há menos de 3 intervalos.
HEALTHCHECK --interval=5m --timeout=10s --start-period=5m \
  CMD bun -e "const f=require('fs'),m=Number(process.env.ESPELHO_INTERVALO_MIN||10)*60e3*3;process.exit(Date.now()-f.statSync(process.env.ESPELHO_ARQUIVO_VIVO||'/tmp/espelho-vivo').mtimeMs<m?0:1)"

CMD ["bun", "--preload", "./preload.ts", "./worker.ts"]
