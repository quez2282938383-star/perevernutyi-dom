# Боевой сервер «Перевёрнутый дом»: пошагово

После этих шагов у вас будет:

- адрес вида `https://api.ваш-домен.kz` с настоящим HTTPS-сертификатом (выдаётся и продлевается сам);
- сервер с базой PostgreSQL, работающий круглосуточно и перезапускающийся после сбоев;
- ежедневные резервные копии базы, которые хранятся 30 дней;
- страницы для магазинов приложений:
  `https://api.ваш-домен.kz/privacy` (политика конфиденциальности, RU/KZ) и
  `https://api.ваш-домен.kz/account/delete` (удаление аккаунта).

Займёт около часа. Опыт администрирования не нужен: команды копируются как есть.

---

## 1. Что купить

**Сервер (VPS) в Казахстане.** Закон РК «О персональных данных и их защите» (ст. 12) требует хранить персональные данные на территории Казахстана. Выбирайте дата-центр в Алматы или Астане.

| Параметр | Что выбрать |
|---|---|
| Система | Ubuntu 24.04 |
| Память | 2 ГБ (1 ГБ — минимум для старта) |
| Процессор | 1–2 ядра |
| Диск | 20 ГБ SSD и больше |

Где взять: PS.kz, Hoster.kz и другие провайдеры с дата-центром в Казахстане. Цены сравните на их сайтах. После оплаты вы получите **IP-адрес** сервера и **пароль root** (или вход по SSH-ключу).

**Домен.** Например, `wowdom.kz`, его можно купить у того же провайдера. Для приложения используем поддомен `api.wowdom.kz`. Без домена HTTPS-сертификат не выдаётся, а Android не пускает приложение на сервер без HTTPS.

## 2. Направить домен на сервер

В панели управления доменом создайте DNS-запись:

| Тип | Имя | Значение |
|---|---|---|
| A | `api` | IP-адрес вашего сервера |

Запись начинает работать за 5–30 минут, иногда до нескольких часов.

## 3. Подключиться к серверу

Windows: PowerShell. macOS: Терминал.

```bash
ssh root@IP_СЕРВЕРА
```

## 4. Установить Docker и закрыть лишние порты

```bash
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 5. Загрузить проект

Через git, если проект в репозитории:

```bash
git clone https://github.com/ВАШ_АККАУНТ/perevernutyi-dom.git
cd perevernutyi-dom/deploy
```

Или архивом: на своём компьютере выполните `scp perevernutyi-dom.zip root@IP_СЕРВЕРА:~`, затем на сервере:

```bash
apt-get install -y unzip && unzip perevernutyi-dom.zip && cd perevernutyi-dom/deploy
```

## 6. Настройки

```bash
./make-env.sh api.wowdom.kz ваша@почта.kz
nano .env
```

Скрипт сам создаст случайные пароли и секреты. В редакторе заполните только реквизиты для политики конфиденциальности:

```
LEGAL_OPERATOR=ИП «Иванов И. И.»        ← как в регистрационных документах
LEGAL_BIN=123456789012                 ← БИН или ИИН
LEGAL_ADDRESS=Республика Казахстан, г. Актау, ...
LEGAL_EMAIL=privacy@wowdom.kz          ← почта для запросов по персональным данным
```

Сохранить и выйти: `Ctrl+O`, `Enter`, `Ctrl+X`.

> ⚠️ Сохраните копию файла `.env` в надёжном месте. Без него не открыть резервные копии, а смена `QR_SECRET` делает недействительными все проданные билеты.

## 7. Запустить

```bash
docker compose up -d --build
```

Первый запуск занимает 2–5 минут. Проверьте, что всё работает:

```bash
docker compose ps                           # все сервисы в состоянии running/healthy
curl https://api.wowdom.kz/api/v1/health    # ответ {"ok":true}
```

Откройте в браузере `https://api.wowdom.kz/privacy`: должна открыться политика с вашими реквизитами.

## 8. Создать администратора

```bash
docker compose exec server npm run create-admin -- "+77001234567" "надёжный-пароль" "Ваше имя"
```

На боевом сервере тестовых аккаунтов нет. Войдите на `https://api.wowdom.kz/admin` и добавьте кассиров в разделе «Сотрудники».

## 9. Собрать приложение с адресом сервера

В `mobile/eas.json` добавьте адрес в профили `preview` и `production`:

```json
"preview": {
  "distribution": "internal",
  "android": { "buildType": "apk" },
  "env": { "EXPO_PUBLIC_API_URL": "https://api.wowdom.kz/api/v1" }
},
"production": {
  "autoIncrement": true,
  "android": { "buildType": "app-bundle" },
  "env": { "EXPO_PUBLIC_API_URL": "https://api.wowdom.kz/api/v1" }
}
```

Затем соберите APK (подробнее — раздел «Сборка APK» в README):

```bash
npm run apk
```

В этой сборке работают вход, покупка, QR и касса, с любого телефона и без компьютера рядом.

## 10. Что указать в Google Play и App Store

| Поле | Значение |
|---|---|
| Privacy Policy URL | `https://api.wowdom.kz/privacy` |
| Account deletion URL (Google Play → Data safety) | `https://api.wowdom.kz/account/delete` |
| Аккаунт для проверяющих | создайте обычного посетителя в приложении и передайте телефон и пароль |

---

## Обслуживание

**Обновить сервер после изменений в коде:**
```bash
cd perevernutyi-dom && git pull && cd deploy && docker compose up -d --build
```

**Логи:**
```bash
docker compose logs -f server
```

**Резервные копии** лежат в `deploy/backups/`, по одному файлу в сутки, 30 дней. Скачать на свой компьютер:
```bash
scp root@IP_СЕРВЕРА:~/perevernutyi-dom/deploy/backups/pd-*.sql.gz .
```

**Восстановить базу из копии** (все данные заменятся данными на дату копии):
```bash
docker compose stop server
gunzip -c backups/pd-2027-01-15_0300.sql.gz | docker compose exec -T db sh -c 'dropdb -U pd pd && createdb -U pd pd && psql -U pd -d pd'
docker compose start server
```

**Что делает сервер сам:**
- удаляет фото льготных документов через 30 дней после даты визита;
- удаляет сообщения об ошибках старше года;
- продлевает HTTPS-сертификат;
- перезапускается после сбоя или перезагрузки VPS.

---

## Проверить без покупки сервера

Пока сервера нет, покупку и кассу можно показать с вашего компьютера через бесплатный туннель Cloudflare. Он даёт временный адрес `https://`:

1. Установите `cloudflared`: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. В одном окне терминала: `npm run dev`.
3. В другом: `cloudflared tunnel --url http://localhost:4000`. Он покажет адрес вида `https://xxxx.trycloudflare.com`.
4. Проверьте его в браузере: `https://xxxx.trycloudflare.com/api/v1/health`.

Пока компьютер включён и окна открыты, этот адрес работает из любой сети. Его можно указать в `EXPO_PUBLIC_API_URL` (`https://xxxx.trycloudflare.com/api/v1`) и собрать тестовый APK. После перезапуска туннеля адрес меняется, и APK придётся собрать заново. Поэтому туннель подходит только для показа, не для работы музея.
