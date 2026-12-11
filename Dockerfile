# JAMHANE üretim imajı. node:sqlite yerleşik olduğu için harici veritabanı yoktur (Node 22.13+).
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=4000 \
    GAMES_PORT=4001 \
    DB_PATH=/app/data/jamhane.db \
    UPLOAD_DIR=/app/storage \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

WORKDIR /app

# Bağımlılıklar ayrı katmanda: kod değişince yeniden indirilmez.
# tsx çalışma anında TypeScript'i çalıştırdığı için geliştirme bağımlılıkları da kurulur.
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund && npm cache clean --force

COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY fx ./fx
# GSAP, Three.js ve Lottie paketleri CSP gereği kendi kökenimizden sunulur.
RUN npm run build:fx
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Uygulama root olmayan kullanıcıyla çalışır; yazabildiği tek yerler veri ve yükleme klasörleri.
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && chmod +x /usr/local/bin/docker-entrypoint.sh \
 && mkdir -p /app/data /app/storage \
 && chown -R node:node /app/data /app/storage
USER node

EXPOSE 4000 4001
VOLUME ["/app/data", "/app/storage"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/saglik').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
