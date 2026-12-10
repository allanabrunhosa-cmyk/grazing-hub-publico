# Base fixada por digest: a etiqueta node:22-slim é republicada e, quando muda, invalida
# todas as camadas (build frio) e troca o Node sem revisão. Atualizar de propósito, por PR:
# ver "Imagem base" em docs/contexto/deploy.md.
FROM node:22-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS base
WORKDIR /app
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# Dependências de execução: sem ferramentas de teste, lint e compilação.
# Prisma CLI e tsx ficam em dependencies porque a partida e as rotinas agendadas os usam.
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

FROM deps AS builder
# O client Prisma depende só do schema: a camada fica em cache enquanto ele não muda.
# src/generated está no .dockerignore, então a cópia do código não sobrescreve o client gerado.
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma7.config.ts ./prisma7.config.ts
RUN npx prisma generate
COPY . .
ARG NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=""
ENV NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY
RUN node -e "require('node:fs').writeFileSync('.next-deployment-id', require('node:crypto').randomUUID())"
# O cache do Turbopack persiste entre builds na montagem do BuildKit e não entra na imagem.
RUN --mount=type=cache,target=/app/.next/cache,sharing=locked npm run build

# Ordem do estágio final: do que muda menos para o que muda mais. Uma camada só é refeita
# e reexportada quando ela ou alguma anterior muda; por isso node_modules (a maior) vem
# antes de qualquer arquivo do código e .next fica por último. O workflow "Imagem Docker"
# reprova a PR se uma mudança só de código deixar de reaproveitar a camada de node_modules.
FROM base AS runner
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/package.json /app/tsconfig.json /app/prisma7.config.ts /app/next.config.ts /app/Dockerfile ./
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/generated ./src/generated
COPY --from=builder \
  /app/scripts/buscar-notas.ts \
  /app/scripts/processar-fiscal-saida.ts \
  /app/scripts/estrutura-fiscal-catalogo.ts \
  /app/scripts/estrutura-fiscal-implantacao.ts \
  /app/scripts/estrutura-fiscal-classificacao-catalogo.ts \
  /app/scripts/estrutura-fiscal-parametros.ts \
  /app/scripts/estrutura-fiscal-nuts-comercial.ts \
  /app/scripts/processar-ifood.ts \
  /app/scripts/historico-importar.ts \
  /app/scripts/clientes-historicos-corrigir.ts \
  /app/scripts/clientes-historicos-arquivos.ts \
  /app/scripts/entregas-historicas-enriquecer.ts \
  /app/scripts/entregas-historicas-arquivos.ts \
  /app/scripts/configurar-email.ts \
  /app/scripts/corrigir-lancamentos-notas-legadas.ts \
  /app/scripts/corrigir-prestadores-nfse.ts \
  /app/scripts/atividades-diagnostico.mjs \
  /app/scripts/atividades-recuperar.mjs \
  /app/scripts/migrations-publicacao-fiscal.mjs \
  ./scripts/
COPY --from=builder \
  /app/scripts/lib/plano-migrations-fiscais.mjs \
  /app/scripts/lib/reconciliacao-migrations-fiscais.mjs \
  ./scripts/lib/
COPY --from=builder /app/src/lib ./src/lib
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/.next-deployment-id ./.next-deployment-id

EXPOSE 3000

# O rollout start-first só desliga a versão anterior depois que esta responder: a espera
# cobre a conferência de migrations e a partida. Qualquer resposta HTTP abaixo de 500 serve
# (o acesso local recebe 421 do controle de host); não consulta banco, para que uma falha
# do banco não reinicie a aplicação em laço.
HEALTHCHECK --interval=15s --timeout=10s --start-period=180s --start-interval=2s --retries=4   CMD ["node", "-e", "require('node:http').get('http://127.0.0.1:3000/login', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"]

CMD ["sh", "-c", "node scripts/migrations-publicacao-fiscal.mjs --bootstrap && npx prisma migrate deploy && npm run start"]
