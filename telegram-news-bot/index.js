import TelegramBot from 'node-telegram-bot-api';
import fetch from 'node-fetch';
import * as dotenv from 'dotenv';

dotenv.config();

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHANNEL_ID = process.env.CHANNEL_ID || '@MuhalifGazete_Bot';
const NEWS_API_KEY = process.env.NEWS_API_KEY;
const INTERVAL_MS = 90 * 1000; // 1.5 dakika

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN eksik! Lütfen .env dosyasına ekleyin.');
  process.exit(1);
}

if (!NEWS_API_KEY) {
  console.error('❌ NEWS_API_KEY eksik! Lütfen .env dosyasına ekleyin.');
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

// Yayınlanan haberleri takip et (tekrar yayınlanmasın)
const publishedUrls = new Set();

// Haber kategorileri ve dilleri
const newsQueries = [
  { q: 'Türkiye', language: 'tr', label: '🇹🇷 Türkiye' },
  { q: 'Turkey', language: 'en', label: '🌍 Dünya' },
  { q: 'technology AI', language: 'en', label: '💻 Teknoloji' },
  { q: 'sports football', language: 'en', label: '⚽ Spor' },
];

let currentCategoryIndex = 0;

async function fetchNews(query, language) {
  const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&language=${language}&sortBy=publishedAt&pageSize=10&apiKey=${NEWS_API_KEY}`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== 'ok') {
      console.error('NewsAPI hatası:', data.message);
      return [];
    }
    return data.articles || [];
  } catch (err) {
    console.error('Haber çekme hatası:', err.message);
    return [];
  }
}

function formatCaption(article, label) {
  const title = article.title || 'Başlık yok';
  const description = article.description || '';
  const source = article.source?.name || 'Bilinmeyen Kaynak';
  const url = article.url || '';
  const publishedAt = article.publishedAt
    ? new Date(article.publishedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })
    : '';

  let caption = `${label}\n\n`;
  caption += `📰 *${escapeMarkdown(title)}*\n\n`;
  if (description) {
    caption += `${escapeMarkdown(description)}\n\n`;
  }
  caption += `🕐 ${publishedAt}\n`;
  caption += `📡 Kaynak: ${escapeMarkdown(source)}\n\n`;
  caption += `🔗 [Haberin tamamını oku](${url})`;

  return caption;
}

function escapeMarkdown(text) {
  if (!text) return '';
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

async function publishNextNews() {
  const category = newsQueries[currentCategoryIndex];
  currentCategoryIndex = (currentCategoryIndex + 1) % newsQueries.length;

  console.log(`📡 ${category.label} haberleri çekiliyor...`);
  const articles = await fetchNews(category.q, category.language);

  // Daha önce yayınlanmamış ilk haberi bul
  const article = articles.find(
    (a) => a.url && !publishedUrls.has(a.url) && a.title && !a.title.includes('[Removed]')
  );

  if (!article) {
    console.log('ℹ️ Yeni haber bulunamadı, sonraki döngüde tekrar deneniyor.');
    return;
  }

  publishedUrls.add(article.url);

  // Sınırsız büyümesini önle
  if (publishedUrls.size > 500) {
    const firstKey = publishedUrls.values().next().value;
    publishedUrls.delete(firstKey);
  }

  const caption = formatCaption(article, category.label);

  try {
    if (article.urlToImage) {
      // Resimli haber gönder
      await bot.sendPhoto(CHANNEL_ID, article.urlToImage, {
        caption: caption,
        parse_mode: 'MarkdownV2',
        // Yorumlar için discussion grubu gerekli - kanal ayarlarından eklenebilir
      });
    } else {
      // Resim yoksa sadece metin gönder
      await bot.sendMessage(CHANNEL_ID, caption, {
        parse_mode: 'MarkdownV2',
        disable_web_page_preview: false,
      });
    }
    console.log(`✅ Haber yayınlandı: ${article.title?.slice(0, 60)}...`);
  } catch (err) {
    console.error('Telegram gönderme hatası:', err.message);

    // Resim yüklenemezse düz metin dene
    if (err.message.includes('photo')) {
      try {
        await bot.sendMessage(CHANNEL_ID, caption, {
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: false,
        });
        console.log('✅ Haber (resiz) yayınlandı.');
      } catch (err2) {
        console.error('Metin gönderme de başarısız:', err2.message);
      }
    }
  }
}

// Bot komutları
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    '👋 Merhaba! Ben bir haber botuyum.\n\n' +
      'Her 1.5 dakikada bir güncel haberler yayınlıyorum.\n\n' +
      'Komutlar:\n' +
      '/haber - Şu an haber yayınla\n' +
      '/durum - Bot durumu'
  );
});

bot.onText(/\/haber/, async (msg) => {
  await bot.sendMessage(msg.chat.id, '📰 Haber yayınlanıyor...');
  await publishNextNews();
});

bot.onText(/\/durum/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    `✅ Bot aktif!\n\n` +
      `📊 Yayınlanan haber sayısı: ${publishedUrls.size}\n` +
      `⏱ Yayın aralığı: 1.5 dakika\n` +
      `📡 Kanal: ${CHANNEL_ID}`
  );
});

// İlk haberi hemen yayınla
console.log('🚀 Telegram Haber Botu başlatılıyor...');
console.log(`📡 Kanal: ${CHANNEL_ID}`);
console.log(`⏱ Yayın aralığı: ${INTERVAL_MS / 1000} saniye`);

publishNextNews();

// Periyodik haber yayını
setInterval(publishNextNews, INTERVAL_MS);

console.log('✅ Bot çalışıyor! Her 1.5 dakikada bir haber yayınlanacak.');
