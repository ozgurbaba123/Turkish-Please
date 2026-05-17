# 📰 Telegram Haber Botu

Sözcü, Halk TV, KRT TV, Now TV, Cumhuriyet, HaberTürk ve NTV haberlerini her 1.5 dakikada bir Telegram kanalına yayınlayan bot. Railway'de 7/24 çalışır.

## Özellikler

- ⏱ Her 1.5 dakikada bir haber yayınlar
- 🖼 Haber resmi + metin birlikte gönderilir
- 📰 7 farklı kaynak: Sözcü, Halk TV, KRT TV, Now TV, Cumhuriyet, HaberTürk, NTV
- 💬 Kullanıcılar yorum yapabilir ve emoji bırakabilir
- 🔔 Her haberde bildirim gider
- 🔄 Aynı haber tekrar yayınlanmaz
- 🆓 API anahtarına gerek yok

## Railway'e Yükleme

### Gereksinimler
- [Railway hesabı](https://railway.app) (ücretsiz)
- Telegram Bot Token (BotFather'dan)

### Adımlar

1. `telegram-news-bot` klasörünü GitHub'a yükleyin
2. Railway'de **"New Project" → "Deploy from GitHub"** seçin
3. Railway **Variables** sekmesine ekleyin:

```
BOT_TOKEN=7989463299:AAGJMZ_AGcDEhy1Ikcbb9AsM7Y7VX4r2cSY
CHANNEL_ID=@MuhalifGazete_Bot
```

4. Deploy — bot otomatik başlar!

### Yorum Özelliği İçin

1. Telegram'da bir grup oluşturun
2. Kanalınızın ayarlarından **"Discussion"** bölümüne gidin
3. Grubu bağlayın → her haberin altında yorum bölümü açılır!

## Haber Kaynakları (10 kanal)

| Kaynak | Yöntem |
|--------|--------|
| Sözcü | Google News RSS |
| Halk TV | Google News RSS |
| KRT TV | Google News RSS |
| Now TV | Google News RSS |
| Cumhuriyet — Son Dakika | Direkt RSS + resim |
| Cumhuriyet — Dünya | Direkt RSS + resim |
| Cumhuriyet — Spor | Direkt RSS + resim |
| Cumhuriyet — Teknoloji | Direkt RSS + resim |
| HaberTürk | Direkt RSS + resim |
| NTV | Direkt RSS |

## Bot Komutları

**Genel:**
- `/start` — Merhaba ve yardım menüsü
- `/haber` — Anında haber yayınla
- `/durum` — Bot durumu ve istatistikler
- `/kaynaklar` — Aktif kaynaklar

**Kişisel Filtre (DM):**
- `/filtre ekle ekonomi` — "ekonomi" kelimesi geçen haberler DM olarak gelsin
- `/filtre ekle galatasaray` — Galatasaray haberleri DM olarak gelsin
- `/filtre sil ekonomi` — Filtreyi kaldır
- `/filtrelerim` — Aktif filtrelerimi listele
- `/filtre temizle` — Tüm filtreleri sil

Filtre sistemi kullanıcı başına çalışır. Her kullanıcı istediği kelimeyi ekleyebilir.
Kullanıcı verileri `users.json` dosyasına kaydedilir (Railway restart'ta silinmez).
