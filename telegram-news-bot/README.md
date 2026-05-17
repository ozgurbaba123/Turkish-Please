# 📰 Telegram Haber Botu

Sözcü ve Cumhuriyet'ten her 1.5 dakikada bir haber çekip Telegram kanalına yayınlayan bot.
Railway'de 7/24 çalışır, Replit kapansa bile durmaz.

## Özellikler

- ⏱ Her 1.5 dakikada bir haber yayınlar
- 🖼 Haber resmi + metin birlikte gönderilir
- 📰 Cumhuriyet + HaberTürk + NTV (Son Dakika, Dünya, Teknoloji, Spor)
- 💬 Kullanıcılar yorum yapabilir ve emoji bırakabilir
- 🔔 Her haberde bildirim gider
- 🔄 Aynı haber tekrar yayınlanmaz
- 🆓 API anahtarına gerek yok — doğrudan RSS kullanır

## Railway'e Yükleme

### 1. Gereksinimler
- [Railway hesabı](https://railway.app) (ücretsiz)
- Telegram Bot Token (BotFather'dan)

### 2. Adımlar

1. Bu `telegram-news-bot` klasörünü GitHub'a yükleyin
2. Railway'de **"New Project" → "Deploy from GitHub"** seçin
3. Railway'de **Variables** sekmesine şunları ekleyin:

```
BOT_TOKEN=7989463299:AAGJMZ_AGcDEhy1Ikcbb9AsM7Y7VX4r2cSY
CHANNEL_ID=@MuhalifGazete_Bot
```

4. Deploy edin — bot otomatik başlar!

### 3. Yorum Özelliği İçin

Kullanıcıların yorum yapabilmesi için:
1. Telegram'da bir **grup** oluşturun
2. Kanalınızın ayarlarından **"Discussion"** bölümüne gidin
3. Oluşturduğunuz grubu bağlayın
4. Artık her haber gönderisinde yorum bölümü açılır!

## Haber Kaynakları

| Kaynak | Kategori |
|--------|----------|
| Cumhuriyet | Son Dakika |
| Cumhuriyet | Dünya |
| Cumhuriyet | Bilim-Teknoloji |
| Cumhuriyet | Spor |
| HaberTürk | Son Dakika |
| NTV | Son Dakika |

## Bot Komutları

- `/start` — Bota merhaba de
- `/haber` — Anında haber yayınla
- `/durum` — Bot durumunu gör
- `/kaynaklar` — Aktif haber kaynaklarını listele
