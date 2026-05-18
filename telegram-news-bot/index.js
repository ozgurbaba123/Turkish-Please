import TelegramBot from 'node-telegram-bot-api';
import RssParser from 'rss-parser';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE = path.join(__dirname, 'users.json');

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHANNEL_ID = process.env.CHANNEL_ID || '@muhalif_gazete';
const INTERVAL_MS = 90 * 1000; // 1.5 dakika

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN eksik!');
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

// ─── Kullanıcı Filtre Yönetimi ───────────────────────────────────────────────

function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    }
  } catch {}
  return {};
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

// { chatId: { name, filters: ['ekonomi', 'spor', ...] } }
let users = loadUsers();

function getUser(chatId) {
  if (!users[chatId]) users[chatId] = { name: '', filters: [] };
  return users[chatId];
}

function addFilter(chatId, keyword) {
  const user = getUser(chatId);
  const kw = keyword.toLowerCase().trim();
  if (!kw) return false;
  if (user.filters.includes(kw)) return false; // zaten var
  user.filters.push(kw);
  saveUsers(users);
  return true;
}

function removeFilter(chatId, keyword) {
  const user = getUser(chatId);
  const kw = keyword.toLowerCase().trim();
  const idx = user.filters.indexOf(kw);
  if (idx === -1) return false;
  user.filters.splice(idx, 1);
  saveUsers(users);
  return true;
}

function clearFilters(chatId) {
  getUser(chatId).filters = [];
  saveUsers(users);
}

// Haber başlığı ve açıklaması kullanıcının filtrelerinden biriyle eşleşiyor mu?
function matchesFilters(title, description, filters) {
  if (!filters || filters.length === 0) return false;
  const text = `${title} ${description}`.toLowerCase();
  return filters.some((kw) => text.includes(kw));
}

// ─── RSS Kaynakları ──────────────────────────────────────────────────────────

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

const publishedUrls = new Set();
let currentFeedIndex = 0;

// ─── Yardımcı Fonksiyonlar ───────────────────────────────────────────────────

const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg', 'video/avi', 'video/quicktime'];

function isVideoType(mimeType) {
  return VIDEO_TYPES.some((t) => String(mimeType || '').toLowerCase().startsWith(t.split('/')[0] + '/'));
}

// Medya tipini ve URL'yi döndürür: { type: 'video'|'image'|null, url: string|null }
function extractMedia(item) {
  // enclosure (RSS standart eki) — video mı, resim mi kontrol et
  if (item.enclosure?.url) {
    const mime = item.enclosure.type || '';
    if (isVideoType(mime)) return { type: 'video', url: item.enclosure.url };
    if (mime.startsWith('image/')) return { type: 'image', url: item.enclosure.url };
  }

  // media:content
  const mc = item.mediaContent || item['media:content'];
  if (mc?.$?.url) {
    const mime = mc.$.type || mc.$.medium || '';
    if (isVideoType(mime) || mime === 'video') return { type: 'video', url: mc.$.url };
    return { type: 'image', url: mc.$.url };
  }

  // media:thumbnail
  const mt = item.mediaThumbnail || item['media:thumbnail'];
  if (mt?.$?.url) return { type: 'image', url: mt.$.url };

  // HTML içeriğinden video veya resim çek
  const content = item.content || item['content:encoded'] || item.summary || '';
  const videoMatch = content.match(/<(?:video|source)[^>]+src=["']([^"']+\.(?:mp4|webm|ogg))["']/i);
  if (videoMatch) return { type: 'video', url: videoMatch[1] };

  const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch) return { type: 'image', url: imgMatch[1] };

  return { type: null, url: null };
}

async function fetchFeed(feed) {
  try {
    const result = await parser.parseURL(feed.url);
    return result.items || [];
  } catch (err) {
    console.error(`❌ RSS hatası (${feed.source}): ${err.message}`);
    return [];
  }
}

function escapeMarkdown(text) {
  if (!text) return '';
  return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

function cleanTitle(title) {
  return (title || '').replace(/\s*-\s*[^-]+$/, '').trim() || title;
}

// Haber son dakika mı? Feed adı veya başlık kontrol edilir
const SON_DAKIKA_KEYWORDS = ['son dakika', 'acil', 'flaş', 'flash', 'breaking'];

function isSonDakika(title, feed) {
  const lowerTitle = (title || '').toLowerCase();
  const lowerLabel = (feed.label || '').toLowerCase();
  return (
    lowerLabel.includes('son dakika') ||
    SON_DAKIKA_KEYWORDS.some((kw) => lowerTitle.includes(kw))
  );
}

async function tryPin(messageId) {
  try {
    await bot.pinChatMessage(CHANNEL_ID, messageId, { disable_notification: false });
    console.log(`📌 Mesaj sabitlendi (id: ${messageId})`);
  } catch (err) {
    console.error(`⚠️ Sabitleme başarısız: ${err.message}`);
  }
}

// Eşleşen filtreleri etiket olarak göster
function matchedTags(title, description, filters) {
  const text = `${title} ${description}`.toLowerCase();
  return filters.filter((kw) => text.includes(kw)).map((kw) => `#${kw}`).join(' ');
}

// ─── Filtre Eşleşince DM Gönder ─────────────────────────────────────────────

async function notifyFilterUsers(title, description, url, feed) {
  const entries = Object.entries(users);
  for (const [chatId, userData] of entries) {
    if (!matchesFilters(title, description, userData.filters)) continue;
    const tags = matchedTags(title, description, userData.filters);
    const text =
      `🔔 Filtre eşleşmesi: ${tags}\n\n` +
      `${feed.label}\n\n` +
      `📰 ${cleanTitle(title)}\n\n` +
      `🔗 ${url}`;
    try {
      await bot.sendMessage(chatId, text, { disable_web_page_preview: false });
    } catch (err) {
      // Kullanıcı botu engellediyse sessizce geç
      if (err.message.includes('blocked') || err.message.includes('chat not found')) {
        delete users[chatId];
        saveUsers(users);
      }
    }
  }
}

// ─── Haber Yayınlama ─────────────────────────────────────────────────────────

async function publishNextNews() {
  const feed = RSS_FEEDS[currentFeedIndex];
  currentFeedIndex = (currentFeedIndex + 1) % RSS_FEEDS.length;

  console.log(`📡 ${feed.label} çekiliyor...`);
  const items = await fetchFeed(feed);

  const item = items.find(
    (a) =>
      (a.link || a.guid) &&
      !publishedUrls.has(a.link || a.guid) &&
      a.title?.trim().length > 5
  );

  if (!item) {
    console.log(`ℹ️ ${feed.source} yeni haber yok.`);
    return;
  }

  const url = item.link || item.guid;
  publishedUrls.add(url);
  if (publishedUrls.size > 1000) {
    publishedUrls.delete(publishedUrls.values().next().value);
  }

  const title = cleanTitle(item.title);
  const description = (item.contentSnippet || item.summary || '').trim();
  const pubDate = item.pubDate
    ? new Date(item.pubDate).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })
    : '';

  const sonDakika = isSonDakika(title, feed);
  const feedLabel = sonDakika
    ? feed.label.replace('🗞', '🚨').replace('📺', '🚨')
    : feed.label;

  // Kanala yayınla
  let sentMsg = null;

  if (feed.type === 'google') {
    let text = `${feedLabel}\n\n📰 ${title}\n\n`;
    if (description?.length > 10) {
      text += `${description.length > 250 ? description.slice(0, 250) + '...' : description}\n\n`;
    }
    if (pubDate) text += `🕐 ${pubDate}\n`;
    text += `📡 Kaynak: ${feed.source}\n\n🔗 ${url}`;

    try {
      sentMsg = await bot.sendMessage(CHANNEL_ID, text, { disable_web_page_preview: false });
      console.log(`✅ [${feed.source}] ${title.slice(0, 50)}`);
    } catch (err) {
      console.error(`❌ Gönderme hatası: ${err.message}`);
    }
  } else {
    const media = extractMedia(item);
    let caption = `${feedLabel}\n\n📰 *${escapeMarkdown(title)}*\n\n`;
    if (description?.length > 10) {
      const short = description.length > 300 ? description.slice(0, 300) + '...' : description;
      caption += `${escapeMarkdown(short)}\n\n`;
    }
    if (pubDate) caption += `🕐 ${escapeMarkdown(pubDate)}\n`;
    caption += `📡 Kaynak: ${escapeMarkdown(feed.source)}\n\n`;
    if (url) caption += `🔗 [Haberin tamamını oku](${url})`;

    try {
      if (media.type === 'video') {
        console.log(`🎬 Video bulundu: ${media.url.slice(0, 60)}`);
        sentMsg = await bot.sendVideo(CHANNEL_ID, media.url, {
          caption,
          parse_mode: 'MarkdownV2',
          supports_streaming: true,
        });
      } else if (media.type === 'image') {
        sentMsg = await bot.sendPhoto(CHANNEL_ID, media.url, { caption, parse_mode: 'MarkdownV2' });
      } else {
        sentMsg = await bot.sendMessage(CHANNEL_ID, caption, {
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: false,
        });
      }
      console.log(`✅ [${feed.source}] [${media.type || 'metin'}] ${title.slice(0, 50)}`);
    } catch (err) {
      console.error(`❌ Gönderme hatası (${media.type}): ${err.message}`);
      try {
        sentMsg = await bot.sendMessage(CHANNEL_ID, caption, {
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: false,
        });
        console.log(`✅ [${feed.source}] Düz metin olarak yayınlandı.`);
      } catch (err2) {
        try {
          sentMsg = await bot.sendMessage(
            CHANNEL_ID,
            `${feedLabel}\n\n📰 ${title}\n\n📡 ${feed.source}\n🔗 ${url}`,
            { disable_web_page_preview: false }
          );
        } catch {}
      }
    }
  }

  // Son dakika ise sabitle
  if (sonDakika && sentMsg?.message_id) {
    console.log(`🚨 Son dakika haberi tespit edildi, sabitleniyor...`);
    await tryPin(sentMsg.message_id);
  }

  // Filtresi olan kullanıcılara DM gönder
  await notifyFilterUsers(title, description, url, feed);
}

// ─── Bot Komutları ────────────────────────────────────────────────────────────

bot.onText(/\/start/, (msg) => {
  const user = getUser(msg.chat.id);
  user.name = msg.from?.first_name || '';
  saveUsers(users);

  bot.sendMessage(
    msg.chat.id,
    `👋 Merhaba ${user.name}!\n\n` +
    `Ben güncel Türk haberlerini takip eden bir botum.\n` +
    `Kanalda her 1.5 dakikada haber yayınlıyorum.\n\n` +
    `🔔 Kişisel filtre kurarak ilgilendiğin konulardaki haberleri doğrudan buraya alabilirsin!\n\n` +
    `📌 Komutlar:\n` +
    `/filtre ekle <kelime> — Filtre ekle\n` +
    `/filtre sil <kelime> — Filtre sil\n` +
    `/filtrelerim — Filtrelerimi göster\n` +
    `/filtre temizle — Tüm filtreleri sil\n` +
    `/haber — Anında haber yayınla\n` +
    `/kaynaklar — Haber kaynakları\n` +
    `/durum — Bot durumu`
  );
});

// /filtre ekle <kelime>
bot.onText(/\/filtre ekle (.+)/, (msg, match) => {
  const keyword = match[1].trim();
  const added = addFilter(msg.chat.id, keyword);
  if (added) {
    bot.sendMessage(
      msg.chat.id,
      `✅ "${keyword}" filtresi eklendi!\n\n` +
      `Artık bu kelimeyi içeren haberler sana otomatik gelecek.\n\n` +
      `/filtrelerim komutuyla tüm filtrelerini görebilirsin.`
    );
  } else {
    bot.sendMessage(msg.chat.id, `ℹ️ "${keyword}" zaten filtrelerinde var.`);
  }
});

// /filtre sil <kelime>
bot.onText(/\/filtre sil (.+)/, (msg, match) => {
  const keyword = match[1].trim();
  const removed = removeFilter(msg.chat.id, keyword);
  if (removed) {
    bot.sendMessage(msg.chat.id, `🗑 "${keyword}" filtresi silindi.`);
  } else {
    bot.sendMessage(msg.chat.id, `ℹ️ "${keyword}" filtrelerinde bulunamadı.`);
  }
});

// /filtre temizle
bot.onText(/\/filtre temizle/, (msg) => {
  clearFilters(msg.chat.id);
  bot.sendMessage(msg.chat.id, '🗑 Tüm filtrelerin temizlendi.');
});

// /filtrelerim
bot.onText(/\/filtrelerim/, (msg) => {
  const user = getUser(msg.chat.id);
  if (user.filters.length === 0) {
    bot.sendMessage(
      msg.chat.id,
      '📭 Henüz filtre eklemedin.\n\n' +
      'Örnek:\n' +
      '/filtre ekle ekonomi\n' +
      '/filtre ekle deprem\n' +
      '/filtre ekle galatasaray'
    );
  } else {
    const list = user.filters.map((f, i) => `${i + 1}. ${f}`).join('\n');
    bot.sendMessage(
      msg.chat.id,
      `🔍 Aktif filtrellerin (${user.filters.length} adet):\n\n${list}\n\n` +
      `Bu kelimeleri içeren haberler sana otomatik gelecek.\n\n` +
      `Silmek için: /filtre sil <kelime>`
    );
  }
});

bot.onText(/\/haber/, async (msg) => {
  await bot.sendMessage(msg.chat.id, '📰 Haber çekiliyor...');
  await publishNextNews();
});

bot.onText(/\/durum/, (msg) => {
  const totalUsers = Object.keys(users).length;
  const usersWithFilters = Object.values(users).filter((u) => u.filters.length > 0).length;
  bot.sendMessage(
    msg.chat.id,
    `✅ Bot aktif!\n\n` +
    `📊 Yayınlanan haber: ${publishedUrls.size}\n` +
    `⏱ Yayın aralığı: 1.5 dakika\n` +
    `📡 Kanal: ${CHANNEL_ID}\n` +
    `📰 Kaynak sayısı: ${RSS_FEEDS.length}\n` +
    `👥 Kayıtlı kullanıcı: ${totalUsers}\n` +
    `🔔 Filtreli kullanıcı: ${usersWithFilters}`
  );
});

bot.onText(/\/kaynaklar/, (msg) => {
  const list = RSS_FEEDS.map((f, i) => `${i + 1}. ${f.label}`).join('\n');
  bot.sendMessage(msg.chat.id, `📰 Aktif haber kaynakları:\n\n${list}`);
});

// ─── Başlat ──────────────────────────────────────────────────────────────────

async function registerCommands() {
  try {
    await bot.setMyCommands([
      { command: 'start',          description: '👋 Bota merhaba de ve yardım menüsünü gör' },
      { command: 'haber',          description: '📰 Şu an bir haber yayınla' },
      { command: 'filtre_ekle',    description: '🔔 Filtre ekle — örn: /filtre_ekle ekonomi' },
      { command: 'filtre_sil',     description: '🗑 Filtre sil — örn: /filtre_sil ekonomi' },
      { command: 'filtrelerim',    description: '📋 Aktif filtrelerimi listele' },
      { command: 'filtre_temizle', description: '🗑 Tüm filtrelerimi temizle' },
      { command: 'kaynaklar',      description: '📡 Aktif haber kaynaklarını gör' },
      { command: 'durum',          description: '📊 Bot durumu ve istatistikler' },
    ]);
    console.log('✅ Telegram komut menüsü ayarlandı.');
  } catch (err) {
    console.error('⚠️ Komut menüsü ayarlanamadı:', err.message);
  }
}

// Telegram slash komutu olarak da çalışsın (alt çizgili versiyon)
bot.onText(/\/filtre_ekle (.+)/, (msg, match) => {
  const keyword = match[1].trim();
  const added = addFilter(msg.chat.id, keyword);
  if (added) {
    bot.sendMessage(
      msg.chat.id,
      `✅ "${keyword}" filtresi eklendi!\n\nBu kelimeyi içeren haberler sana otomatik gelecek.\n\n/filtrelerim komutuyla tüm filtrelerini görebilirsin.`
    );
  } else {
    bot.sendMessage(msg.chat.id, `ℹ️ "${keyword}" zaten filtrelerinde var.`);
  }
});

bot.onText(/\/filtre_sil (.+)/, (msg, match) => {
  const keyword = match[1].trim();
  const removed = removeFilter(msg.chat.id, keyword);
  if (removed) {
    bot.sendMessage(msg.chat.id, `🗑 "${keyword}" filtresi silindi.`);
  } else {
    bot.sendMessage(msg.chat.id, `ℹ️ "${keyword}" filtrelerinde bulunamadı.`);
  }
});

bot.onText(/\/filtre_temizle/, (msg) => {
  clearFilters(msg.chat.id);
  bot.sendMessage(msg.chat.id, '🗑 Tüm filtrelerin temizlendi.');
});

console.log('🚀 Telegram Haber Botu başlatılıyor...');
console.log(`📡 Kanal: ${CHANNEL_ID}`);
console.log(`⏱ Yayın aralığı: ${INTERVAL_MS / 1000} saniye`);
console.log(`📰 Kaynaklar: Sözcü, Halk TV, KRT TV, Now TV, Cumhuriyet, HaberTürk, NTV`);

registerCommands();
publishNextNews();
setInterval(publishNextNews, INTERVAL_MS);

console.log('✅ Bot çalışıyor!');
