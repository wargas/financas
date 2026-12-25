# Serviço de sincronização do espelho do Despezzas (espelho/worker.ts).
# Build a partir da raiz do repositório:
#   docker build -f espelho/Dockerfile -t financas-espelho .
FROM oven/bun:1.4.5-slim

WORKDIR /app

# Só as dependências que o serviço usa, nas versões travadas do bun.lock.
COPY package.json bun.lock ./
COPY espelho/dependencias.ts ./espelho/
RUN bun ./espelho/dependencias.ts \
  && bun install --ignore-scripts --no-save \
  && rm -rf ~/.bun/install/cache

ENV NODE_ENV=production
COPY tsconfig.json ./
COPY lib ./lib
COPY espelho ./espelho

USER bun
# Saudável se a última rodada terminou há menos de 3 intervalos.
HEALTHCHECK --interval=5m --timeout=10s --start-period=5m \
  CMD bun -e "const f=require('fs'),m=Number(process.env.ESPELHO_INTERVALO_MIN||10)*60e3*3;process.exit(Date.now()-f.statSync(process.env.ESPELHO_ARQUIVO_VIVO||'/tmp/espelho-vivo').mtimeMs<m?0:1)"

CMD ["bun", "--preload", "./espelho/preload.ts", "./espelho/worker.ts"]
