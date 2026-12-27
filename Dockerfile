# Image de la DÉMONSTRATION : exemples inventés, base en mémoire, rien à sauvegarder.
# La production aura la sienne quand l'envoi des codes sera branché.
FROM node:22-bookworm-slim AS construction
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/noyau/package.json packages/noyau/
COPY apps/client/package.json apps/client/
COPY apps/serveur/package.json apps/serveur/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
RUN VITE_DEMO=1 pnpm build && pnpm --filter @fiessou/serveur deploy --legacy --prod /sortie

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 DOSSIER_CLIENT=./client
WORKDIR /app
COPY --from=construction /sortie/node_modules ./node_modules
COPY --from=construction /sortie/package.json ./
COPY --from=construction /app/apps/serveur/dist ./dist
COPY --from=construction /app/apps/serveur/migrations ./migrations
COPY --from=construction /app/apps/client/dist ./client
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/sante').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Sans DEMO_CODE, le serveur refuse de démarrer.
CMD ["node", "dist/index.js"]
