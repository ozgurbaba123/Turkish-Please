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
// type: 'direct' → resim RSS'den gelir, type: 'google' → Telegram link önizlemesiyle resim gösterilir
const RSS_FEEDS = [
  {
    url: 'https://news.google.com/rss/search?q=site:sozcu.com.tr&hl=tr&gl=TR&ceid=TR:tr',
    label: '🗞 Sözcü',
    source: 'Sözcü',
    type: 'google',
  },
  {
    url: 'https://news.google.com/rss/search?q=site:halktv.com.tr&hl=tr&gl=TR&ceid=TR:tr',
    label: '📺 Halk TV',
    source: 'Halk TV',
    type: 'google',
  },
  {
    url: 'https://news.google.com/rss/search?q=site:krttv.com.tr&hl=tr&gl=TR&ceid=TR:tr',
    label: '📺 KRT TV',
    source: 'KRT TV',
    type: 'google',
  },
  {
    url: 'https://news.google.com/rss/search?q=site:nowtv.com.tr&hl=tr&gl=TR&ceid=TR:tr',
    label: '📺 Now TV',
    source: 'Now TV',
    type: 'google',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/son_dakika.xml',
    label: '🗞 Cumhuriyet | Son Dakika',
    source: 'Cumhuriyet',
    type: 'direct',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/4',
    label: '🌍 Cumhuriyet | Dünya',
    source: 'Cumhuriyet',
    type: 'direct',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/8',
    label: '⚽ Cumhuriyet | Spor',
    source: 'Cumhuriyet',
    type: 'direct',
  },
  {
    url: 'https://www.cumhuriyet.com.tr/rss/10',
    label: '💻 Cumhuriyet | Teknoloji',
    source: 'Cumhuriyet',
    type: 'direct',
  },
  {
    url: 'https://www.haberturk.com/rss',
    label: '🗞 HaberTürk',
    source: 'HaberTürk',
    type: 'direct',
  },
  {
    url: 'https://www.ntv.com.tr/son-dakika.rss',
    label: '📺 NTV | Son Dakika',
    source: 'NTV',
    type: 'direct',
  },
];

// Daha önce yayınlanan haberleri takip et
const publishedUrls = new Set();

let currentFeedIndex = 0;

function extractImage(item) {
  if (item.mediaContent?.$?.url) return item.mediaContent.$.url;
  if (item.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  if (item.enclosure?.url) return item.enclosure.url;
  if (item['media:content']?.$?.url) return item['media:content'].$.url;
  if (item['media:thumbnail']?.$?.url) return item['media:thumbnail'].$.url;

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

function escapeMarkdown(text) {
  if (!text) return '';
  return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

function cleanTitle(title) {
  // Google News'den gelen başlıklarda " - Kaynak Adı" gibi ekler olabilir, temizle
  return (title || '').replace(/\s*-\s*[^-]+$/, '').trim() || title;
}

async function publishNextNews() {
  const feed = RSS_FEEDS[currentFeedIndex];
  currentFeedIndex = (currentFeedIndex + 1) % RSS_FEEDS.length;

  console.log(`📡 ${feed.label} haberleri çekiliyor...`);
  const items = await fetchFeed(feed);

  const item = items.find(
    (a) =>
      (a.link || a.guid) &&
      !publishedUrls.has(a.link || a.guid) &&
      a.title &&
      a.title.trim().length > 5
  );

  if (!item) {
    console.log(`ℹ️ ${feed.source} için yeni haber yok.`);
    return;
  }

  const url = item.link || item.guid;
  publishedUrls.add(url);

  if (publishedUrls.size > 1000) {
    const firstKey = publishedUrls.values().next().value;
    publishedUrls.delete(firstKey);
  }

  const title = cleanTitle(item.title);
  const description = (item.contentSnippet || item.summary || '').trim();
  const pubDate = item.pubDate
    ? new Date(item.pubDate).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })
    : '';

  if (feed.type === 'google') {
    // Google News haberleri: Telegram link önizlemesi resmi otomatik çeker
    let text = `${feed.label}\n\n`;
    text += `📰 ${title}\n\n`;
    if (description && description.length > 10) {
      const short = description.length > 250 ? description.slice(0, 250) + '...' : description;
      text += `${short}\n\n`;
    }
    if (pubDate) text += `🕐 ${pubDate}\n`;
    text += `📡 Kaynak: ${feed.source}\n\n`;
    text += `🔗 ${url}`;

    try {
      await bot.sendMessage(CHANNEL_ID, text, {
        disable_web_page_preview: false, // Telegram haberin resmini önizleme olarak gösterir
      });
      console.log(`✅ [${feed.source}] Yayınlandı: ${title.slice(0, 50)}`);
    } catch (err) {
      console.error(`❌ Gönderme hatası: ${err.message}`);
    }
  } else {
    // Direkt RSS: resim varsa sendPhoto, yoksa sendMessage
    const imageUrl = extractImage(item);

    let caption = `${feed.label}\n\n`;
    caption += `📰 *${escapeMarkdown(title)}*\n\n`;
    if (description && description.length > 10) {
      const short = description.length > 300 ? description.slice(0, 300) + '...' : description;
      caption += `${escapeMarkdown(short)}\n\n`;
    }
    if (pubDate) caption += `🕐 ${escapeMarkdown(pubDate)}\n`;
    caption += `📡 Kaynak: ${escapeMarkdown(feed.source)}\n\n`;
    if (url) caption += `🔗 [Haberin tamamını oku](${url})`;

    try {
      if (imageUrl) {
        await bot.sendPhoto(CHANNEL_ID, imageUrl, {
          caption,
          parse_mode: 'MarkdownV2',
        });
      } else {
        await bot.sendMessage(CHANNEL_ID, caption, {
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: false,
        });
      }
      console.log(`✅ [${feed.source}] Yayınlandı: ${title.slice(0, 50)}`);
    } catch (err) {
      console.error(`❌ Gönderme hatası: ${err.message}`);
      // Yedek: düz metin dene
      try {
        const plain =
          `${feed.label}\n\n📰 ${title}\n\n` +
          `📡 Kaynak: ${feed.source}\n🔗 ${url}`;
        await bot.sendMessage(CHANNEL_ID, plain, { disable_web_page_preview: false });
        console.log(`✅ [${feed.source}] Düz metin olarak yayınlandı.`);
      } catch (err2) {
        console.error(`❌ Yedek gönderme de başarısız: ${err2.message}`);
      }
    }
  }
}

// Bot komutları
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    '👋 Merhaba! Ben güncel Türk haberlerini takip eden bir botum.\n\n' +
      '📰 Her 1.5 dakikada bir haber yayınlıyorum.\n\n' +
      'Komutlar:\n' +
      '/haber — Şu an haber yayınla\n' +
      '/durum — Bot durumu\n' +
      '/kaynaklar — Haber kaynakları'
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
console.log(`📰 Kaynaklar: Sözcü, Halk TV, KRT TV, Now TV, Cumhuriyet, HaberTürk, NTV`);

publishNextNews();
setInterval(publishNextNews, INTERVAL_MS);

console.log('✅ Bot çalışıyor!');
