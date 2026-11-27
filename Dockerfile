# Next.js web container (Debian slim for full @electric-sql/pglite WASM compatibility)
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_STANDALONE=1
RUN npm run build || npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

# Copy standalone Next.js build + static/public assets
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Copy PGlite WASM/data assets explicitly (Next.js file tracing omits dynamic WASM assets)
COPY --from=builder /app/node_modules/@electric-sql/pglite/dist/ ./node_modules/@electric-sql/pglite/dist/

# Copy runtime SQL schema, clinical JSON configs, and synthetic demo fixtures
COPY --from=builder /app/supabase ./supabase
COPY --from=builder /app/data ./data
COPY --from=builder /app/fixtures ./fixtures

RUN mkdir -p /app/.data/pglite && chown -R nextjs:nodejs /app/.data

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=25s \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
