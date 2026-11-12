# syntax=docker/dockerfile:1

# --- Etap budowania: instalacja zależności i build Vite do /app/dist ---
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- Etap uruchomieniowy: statyczny serwer nginx ---
# Uwaga: w jednym z kolejnych kamieni milowych ten etap zostanie zastąpiony
# małym serwerem Node (przekaźnik WebSocket do widoku graczy).
FROM nginx:1.29-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
