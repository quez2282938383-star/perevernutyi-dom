#!/bin/sh
# Создаёт deploy/.env со случайными секретами.
#   ./make-env.sh api.example.kz you@example.kz
set -eu
cd "$(dirname "$0")"
if [ -f .env ]; then
  echo "deploy/.env уже существует — не перезаписываю (секреты должны оставаться прежними)."
  exit 1
fi
if [ $# -lt 2 ]; then
  echo "Использование: ./make-env.sh <домен сервера> <email для HTTPS-сертификата>"
  echo "Пример:        ./make-env.sh api.wowdom.kz owner@wowdom.kz"
  exit 1
fi
rand() { openssl rand -hex 32; }
umask 077
cat > .env <<ENV
# Домен API (A-запись должна указывать на IP этого сервера) и почта для Let's Encrypt.
DOMAIN=$1
ACME_EMAIL=$2

# Секреты. Сгенерированы автоматически; не меняйте после запуска:
# смена QR_SECRET сделает недействительными все выпущенные билеты.
POSTGRES_PASSWORD=$(rand)
JWT_SECRET=$(rand)
JWT_REFRESH_SECRET=$(rand)
QR_SECRET=$(rand)

# desk — деньги принимает кассир на входе (пока нет договора с банком).
PAYMENT_MODE=desk

# Реквизиты для страницы /privacy — заполните обязательно.
LEGAL_OPERATOR=ИП «Название» (или ТОО «Название»)
LEGAL_BIN=000000000000
LEGAL_ADDRESS=Республика Казахстан, г. Актау, ...
LEGAL_EMAIL=privacy@example.kz
LEGAL_EFFECTIVE_DATE=$(date +%d.%m.%Y)
ENV
echo "Готово: deploy/.env создан. Откройте его и заполните строки LEGAL_*."
