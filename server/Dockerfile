# Боевой образ сервера. Собирается из корня репозитория (нужна папка shared/):
#   docker build -f server/Dockerfile .
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Сначала только зависимости — слой кэшируется между обновлениями кода.
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY shared ./shared
COPY server ./server

# Папка для фото льготных документов (монтируется как том).
RUN mkdir -p /data/uploads && chown -R node:node /data /app/server
USER node
WORKDIR /app/server

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health >/dev/null || exit 1
CMD ["node", "--import", "tsx", "src/index.ts"]
