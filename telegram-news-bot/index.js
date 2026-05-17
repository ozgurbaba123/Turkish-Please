import TelegramBot from 'node-telegram-bot-api';
import RssParser from 'rss-parser';
import * as dotenv from 'dotenv';

dotenv.config();

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHANNEL_ID = process.env.CHANNEL_ID || '@MuhalifGazete_Bot';
const INTERVAL_MS = 90 * 1000; // 1.5 dakika

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN eksik! Lütfen .env dosyasına ekleyin.');
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

const parser = new RssParser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: false }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: false }],
      ['enclosure', 'enclosure', { keepArray: false }],
    ],
  },
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)',
    'Accept': 'application/rss+xml, application/xml, text/xml',
  },
});

// RSS kaynakları
const RSS_FEEDS = [
  {
    url: 'https://www.cumhuriyet.com.tr/rss/son_dakika.xml',
    label: '🗞 Cumhuriyet | Son Dakika',
    source: 'Cumhuriyet',
  },
  {
    url: 'https://www.haberturk.com/rss',
    label: '🗞 HaberTürk | Son Dakika',
    source: 'HaberTürk',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/4',
    label: '🌍 Cumhuriyet | Dünya',
    source: 'Cumhuriyet',
  },
  {
    url: 'https://www.ntv.com.tr/son-dakika.rss',
    label: '🗞 NTV | Son Dakika',
    source: 'NTV',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/10',
    label: '💻 Cumhuriyet | Bilim-Teknoloji',
    source: 'Cumhuriyet',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/8',
    label: '⚽ Cumhuriyet | Spor',
    source: 'Cumhuriyet',
  },
];

// Daha önce yayınlanan haberleri takip et
const publishedUrls = new Set();

let currentFeedIndex = 0;

function extractImage(item) {
  // Farklı RSS formatlarında resim alanları
  if (item.mediaContent?.$ ?.url) return item.mediaContent.$.url;
  if (item.mediaThumbnail?.$ ?.url) return item.mediaThumbnail.$.url;
  if (item.enclosure?.url) return item.enclosure.url;
  if (item['media:content']?.$ ?.url) return item['media:content'].$.url;
  if (item['media:thumbnail']?.$ ?.url) return item['media:thumbnail'].$.url;

  // İçerikten resim URL'si çek
  const content = item.content || item['content:encoded'] || item.summary || '';
  const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch) return imgMatch[1];

  return null;
}

async function fetchFeed(feed) {
  try {
    const result = await parser.parseURL(feed.url);
    return result.items || [];
  } catch (err) {
    console.error(`❌ RSS çekme hatası (${feed.source}): ${err.message}`);
    return [];
  }
}

function formatCaption(item, feed) {
  const title = (item.title || 'Başlık yok').trim();
  const description = (item.contentSnippet || item.summary || '').trim();
  const link = item.link || item.guid || '';
  const pubDate = item.pubDate
    ? new Date(item.pubDate).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })
    : '';

  let caption = `${feed.label}\n\n`;
  caption += `📰 *${escapeMarkdown(title)}*\n\n`;

  if (description && description.length > 10) {
    const shortDesc = description.length > 300 ? description.slice(0, 300) + '...' : description;
    caption += `${escapeMarkdown(shortDesc)}\n\n`;
  }

  if (pubDate) caption += `🕐 ${escapeMarkdown(pubDate)}\n`;
  caption += `📡 Kaynak: ${escapeMarkdown(feed.source)}\n\n`;
  if (link) caption += `🔗 [Haberin tamamını oku](${link})`;

  return caption;
}

function escapeMarkdown(text) {
  if (!text) return '';
  return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

async function publishNextNews() {
  const feed = RSS_FEEDS[currentFeedIndex];
  currentFeedIndex = (currentFeedIndex + 1) % RSS_FEEDS.length;

  console.log(`📡 ${feed.label} haberleri çekiliyor...`);
  const items = await fetchFeed(feed);

  // Daha önce yayınlanmamış ilk haberi bul
  const item = items.find(
    (a) =>
      (a.link || a.guid) &&
      !publishedUrls.has(a.link || a.guid) &&
      a.title &&
      a.title.trim().length > 5
  );

  if (!item) {
    console.log(`ℹ️ ${feed.source} için yeni haber yok, sonraki kaynağa geçiliyor.`);
    return;
  }

  const url = item.link || item.guid;
  publishedUrls.add(url);

  // Sınırsız büyümesini önle
  if (publishedUrls.size > 1000) {
    const firstKey = publishedUrls.values().next().value;
    publishedUrls.delete(firstKey);
  }

  const imageUrl = extractImage(item);
  const caption = formatCaption(item, feed);

  try {
    if (imageUrl) {
      await bot.sendPhoto(CHANNEL_ID, imageUrl, {
        caption: caption,
        parse_mode: 'MarkdownV2',
      });
    } else {
      await bot.sendMessage(CHANNEL_ID, caption, {
        parse_mode: 'MarkdownV2',
        disable_web_page_preview: false,
      });
    }
    console.log(`✅ Yayınlandı [${feed.source}]: ${item.title?.slice(0, 60)}`);
  } catch (err) {
    console.error(`❌ Telegram gönderme hatası: ${err.message}`);

    // Resim yüklenemezse düz metin dene
    if (imageUrl && (err.message.includes('photo') || err.message.includes('PHOTO'))) {
      try {
        await bot.sendMessage(CHANNEL_ID, caption, {
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: false,
        });
        console.log('✅ Haber (resiz) yayınlandı.');
      } catch (err2) {
        // MarkdownV2 de tutmuyorsa düz metin gönder
        try {
          const plainCaption =
            `${feed.label}\n\n` +
            `📰 ${item.title}\n\n` +
            `📡 Kaynak: ${feed.source}\n` +
            `🔗 ${item.link || ''}`;
          await bot.sendMessage(CHANNEL_ID, plainCaption);
          console.log('✅ Haber (düz metin) yayınlandı.');
        } catch (err3) {
          console.error('❌ Tüm gönderme denemeleri başarısız:', err3.message);
        }
      }
    }
  }
}

// Bot komutları
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    '👋 Merhaba! Ben Cumhuriyet, HaberTürk ve NTV haberlerini takip eden bir botum.\n\n' +
      '📰 Her 1.5 dakikada bir güncel haber yayınlıyorum.\n\n' +
      'Komutlar:\n' +
      '/haber - Şu an haber yayınla\n' +
      '/durum - Bot durumu\n' +
      '/kaynaklar - Haber kaynakları'
  );
});

bot.onText(/\/haber/, async (msg) => {
  await bot.sendMessage(msg.chat.id, '📰 Haber çekiliyor...');
  await publishNextNews();
});

bot.onText(/\/durum/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    `✅ Bot aktif!\n\n` +
      `📊 Yayınlanan haber sayısı: ${publishedUrls.size}\n` +
      `⏱ Yayın aralığı: 1.5 dakika\n` +
      `📡 Kanal: ${CHANNEL_ID}\n` +
      `📰 Kaynak sayısı: ${RSS_FEEDS.length}`
  );
});

bot.onText(/\/kaynaklar/, (msg) => {
  const list = RSS_FEEDS.map((f, i) => `${i + 1}. ${f.label}`).join('\n');
  bot.sendMessage(msg.chat.id, `📰 Aktif haber kaynakları:\n\n${list}`);
});

// Başlat
console.log('🚀 Telegram Haber Botu başlatılıyor...');
console.log(`📡 Kanal: ${CHANNEL_ID}`);
console.log(`⏱ Yayın aralığı: ${INTERVAL_MS / 1000} saniye`);
console.log(`📰 Kaynaklar: Sözcü, Cumhuriyet`);

publishNextNews();
setInterval(publishNextNews, INTERVAL_MS);

console.log('✅ Bot çalışıyor!');
