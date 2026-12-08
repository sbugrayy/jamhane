#!/bin/sh
# Konteyner başlangıcı: veritabanı yoksa (ilk kurulum) ve DEMO_SEED=1 ise demo verisi yüklenir.
# Var olan veritabanına dokunulmaz; yeniden dağıtımlar veriyi silmez.
set -e

if [ ! -f "$DB_PATH" ] && [ "${DEMO_SEED:-0}" = "1" ]; then
  echo "Veritabanı bulunamadı, demo verisi yükleniyor..."
  node --import tsx src/db/seed.ts
fi

exec node --import tsx src/server.ts
