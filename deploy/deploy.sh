#!/usr/bin/env bash
# JAMHANE'yi sunucuda günceller ve yeniden başlatır. Sunucuda depo klasörünün içinde çalıştırın:
#   ./deploy/deploy.sh
# İlk çalıştırmada .env dosyasını .env.example'dan oluşturur ve rastgele bir APP_SECRET üretir.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Son kod çekiliyor"
git pull --ff-only

if [ ! -f .env ]; then
  echo "==> .env oluşturuluyor"
  cp .env.example .env
  # 80 portunu başka bir servis (ör. nginx) kullanıyorsa Caddy'nin HTTP girişi içeride kalır.
  if ss -tln 2>/dev/null | grep -qE '[:.]80[[:space:]]'; then
    sed -i 's/^HTTP_BIND=.*/HTTP_BIND=127.0.0.1:8088/' .env
    echo "==> 80 portu kullanımda: Caddy HTTP girişi 127.0.0.1:8088'e bağlandı (http:// yönlendirmesi için bkz. deploy/nginx-jamhane.conf)"
  fi
fi
if ! grep -qE '^APP_SECRET=.+' .env; then
  secret="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  sed -i "s/^APP_SECRET=.*/APP_SECRET=${secret}/" .env
  echo "==> APP_SECRET üretildi"
fi

echo "==> İmaj derleniyor ve konteynerler başlatılıyor"
docker compose up -d --build --remove-orphans

echo "==> Eski imajlar temizleniyor"
docker image prune -f >/dev/null

echo "==> Durum"
docker compose ps
domain="$(grep -E '^APP_DOMAIN=' .env | cut -d= -f2)"
echo "Yayında: https://${domain}"
