# 📰 Telegram Haber Botu

Her 1.5 dakikada bir otomatik haber yayınlayan Telegram botu. Railway'de 7/24 çalışır.

## Özellikler

- ⏱ Her 1.5 dakikada bir haber yayınlar
- 🖼 Haber resmi + metin birlikte gönderilir
- 🌍 Türkiye, Dünya, Teknoloji ve Spor haberleri karışık
- 💬 Kullanıcılar yorum yapabilir ve emoji bırakabilir
- 🔔 Her haberde bildirim gider
- 🔄 Aynı haber tekrar yayınlanmaz

## Railway'e Yükleme

### 1. Gereksinimler
- [Railway hesabı](https://railway.app) (ücretsiz)
- [NewsAPI anahtarı](https://newsapi.org/register) (ücretsiz)
- Telegram Bot Token (BotFather'dan)

### 2. Adımlar

1. Bu klasörü GitHub'a yükleyin
2. Railway'de **"New Project" → "Deploy from GitHub"** seçin
3. Railway'de **Variables** sekmesine şunları ekleyin:

```
BOT_TOKEN=7989463299:AAGJMZ_AGcDEhy1Ikcbb9AsM7Y7VX4r2cSY
CHANNEL_ID=@MuhalifGazete_Bot
NEWS_API_KEY=buraya_newsapi_anahtarinizi_yazin
```

4. Deploy edin — bot otomatik başlar!

### 3. Kanal Ayarları

Kullanıcıların yorum yapabilmesi için:
1. Telegram'da bir **grup** oluşturun (tartışma grubu)
2. Kanalınızın ayarlarından **"Discussion"** bölümüne gidin
3. Oluşturduğunuz grubu tartışma grubu olarak ekleyin
4. Artık her haber gönderisinde yorum bölümü açılır!

## Komutlar

- `/start` — Bota merhaba de
- `/haber` — Anında haber yayınla
- `/durum` — Bot durumunu gör
