# Image de la plateforme : l'API Express sert aussi le site (une seule origine, un seul port).
# Construite et publiée sur GitHub Container Registry par la CI à chaque merge sur main.

# 1. Site (SvelteKit, fichiers statiques). Les variables PUBLIC_* ne sont pas secrètes.
FROM node:24-alpine AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN cp .env.example .env \
  && sed -i 's|^PUBLIC_API_URL=.*|PUBLIC_API_URL=/api|' .env \
  && npm run build

# 2. API (TypeScript compilé, dépendances de production uniquement).
FROM node:24-alpine AS api
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

# 3. Image finale. Les secrets (Firebase, start.gg) sont donnés au lancement, jamais dans l'image.
FROM node:24-alpine
ENV NODE_ENV=production PORT=6100 WEB_DIR=/app/web
WORKDIR /app/backend
COPY --from=api /app/backend/package.json ./
COPY --from=api /app/backend/node_modules ./node_modules
COPY --from=api /app/backend/dist ./dist
COPY --from=web /app/frontend/build /app/web
USER node
EXPOSE 6100
CMD ["node", "dist/index.js"]
