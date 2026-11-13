# syntax=docker/dockerfile:1

# --- Etap budowania: instalacja zależności i build Vite do /app/dist ---
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- Etap uruchomieniowy: serwer Node (statyczne pliki + przekaźnik WebSocket) ---
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/shared ./src/shared
# Testy nie są potrzebne w obrazie
RUN find server src/shared -name '*.test.ts' -delete
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8080/api/info >/dev/null || exit 1
CMD ["node", "server/index.ts"]
