import TelegramBot from 'node-telegram-bot-api';
import RssParser from 'rss-parser';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE  = path.join(__dirname, 'users.json');
const CONFIG_FILE = path.join(__dirname, 'config.json');

const BOT_TOKEN  = process.env.BOT_TOKEN;
const CHANNEL_ID = process.env.CHANNEL_ID || '@muhalif_gazete';
const ADMIN_ID   = process.env.ADMIN_ID ? Number(process.env.ADMIN_ID) : 7915763474;

if (!BOT_TOKEN) { console.error('❌ BOT_TOKEN eksik!'); process.exit(1); }

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

const parser = new RssParser({
  customFields: {
    item: [
      ['media:content',   'mediaContent',   { keepArray: false }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: false }],
      ['enclosure',       'enclosure',      { keepArray: false }],
    ],
  },
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)',
    'Accept': 'application/rss+xml, application/xml, text/xml',
  },
});

// ─── RSS Kaynakları ──────────────────────────────────────────────────────────

const RSS_FEEDS = [
  { id: 'sozcu',         url: 'https://news.google.com/rss/search?q=site:sozcu.com.tr&hl=tr&gl=TR&ceid=TR:tr',    label: '🗞 Sözcü',                  source: 'Sözcü',       type: 'google' },
  { id: 'halktv',        url: 'https://news.google.com/rss/search?q=site:halktv.com.tr&hl=tr&gl=TR&ceid=TR:tr',   label: '📺 Halk TV',                source: 'Halk TV',     type: 'google' },
  { id: 'krttv',         url: 'https://news.google.com/rss/search?q=site:krttv.com.tr&hl=tr&gl=TR&ceid=TR:tr',    label: '📺 KRT TV',                 source: 'KRT TV',      type: 'google' },
  { id: 'nowtv',         url: 'https://news.google.com/rss/search?q=site:nowtv.com.tr&hl=tr&gl=TR&ceid=TR:tr',    label: '📺 Now TV',                 source: 'Now TV',      type: 'google' },
  { id: 'cumhuriyet_sd', url: 'https://www.cumhuriyet.com.tr/rss/son_dakika.xml',                                  label: '🗞 Cumhuriyet | Son Dakika', source: 'Cumhuriyet',  type: 'direct' },
  { id: 'cumhuriyet_du', url: 'https://www.cumhuriyet.com.tr/rss/4',                                              label: '🌍 Cumhuriyet | Dünya',      source: 'Cumhuriyet',  type: 'direct' },
  { id: 'cumhuriyet_sp', url: 'https://www.cumhuriyet.com.tr/rss/8',                                              label: '⚽ Cumhuriyet | Spor',       source: 'Cumhuriyet',  type: 'direct' },
  { id: 'cumhuriyet_tk', url: 'https://www.cumhuriyet.com.tr/rss/10',                                             label: '💻 Cumhuriyet | Teknoloji',  source: 'Cumhuriyet',  type: 'direct' },
  { id: 'haberturk',     url: 'https://www.haberturk.com/rss',                                                    label: '🗞 HaberTürk',              source: 'HaberTürk',   type: 'direct' },
  { id: 'ntv',           url: 'https://www.ntv.com.tr/son-dakika.rss',                                            label: '📺 NTV | Son Dakika',        source: 'NTV',         type: 'direct' },
];

// ─── Yapılandırma (config.json) ──────────────────────────────────────────────

const DEFAULT_CONFIG = {
  intervalMs:   90 * 1000,
  enabledFeeds: RSS_FEEDS.map(f => f.id), // hepsi başlangıçta aktif
  feedIndex:    0,
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
  } catch {}
  return { ...DEFAULT_CONFIG };
}

function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

let config = loadConfig();

function getActiveFeed() {
  const active = RSS_FEEDS.filter(f => config.enabledFeeds.includes(f.id));
  if (active.length === 0) return null;
  const idx = config.feedIndex % active.length;
  return active[idx];
}

function advanceFeedIndex() {
  const active = RSS_FEEDS.filter(f => config.enabledFeeds.includes(f.id));
  if (active.length === 0) return;
  config.feedIndex = (config.feedIndex + 1) % active.length;
  saveConfig();
}

// ─── Zamanlayıcı ─────────────────────────────────────────────────────────────

let timer = null;

function startTimer() {
  if (timer) clearInterval(timer);
  timer = setInterval(publishNextNews, config.intervalMs);
}

// ─── Kullanıcı Filtre Yönetimi ───────────────────────────────────────────────

function loadUsers() {
  try { if (fs.existsSync(USERS_FILE)) return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch {}
  return {};
}
function saveUsers() { fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2)); }

let users = loadUsers();

function getUser(chatId) {
  if (!users[chatId]) users[chatId] = { name: '', filters: [] };
  return users[chatId];
}
function addFilter(chatId, kw) {
  const u = getUser(chatId); kw = kw.toLowerCase().trim();
  if (!kw || u.filters.includes(kw)) return false;
  u.filters.push(kw); saveUsers(); return true;
}
function removeFilter(chatId, kw) {
  const u = getUser(chatId); kw = kw.toLowerCase().trim();
  const i = u.filters.indexOf(kw); if (i === -1) return false;
  u.filters.splice(i, 1); saveUsers(); return true;
}
function clearFilters(chatId) { getUser(chatId).filters = []; saveUsers(); }
function matchesFilters(title, desc, filters) {
  if (!filters?.length) return false;
  const t = `${title} ${desc}`.toLowerCase();
  return filters.some(k => t.includes(k));
}
function matchedTags(title, desc, filters) {
  const t = `${title} ${desc}`.toLowerCase();
  return filters.filter(k => t.includes(k)).map(k => `#${k}`).join(' ');
}

// ─── Medya ───────────────────────────────────────────────────────────────────

const VIDEO_TYPES = ['video/mp4','video/webm','video/ogg','video/avi','video/quicktime'];
function isVideoType(m) { return VIDEO_TYPES.some(t => String(m||'').toLowerCase().startsWith(t.split('/')[0]+'/')); }

function extractMedia(item) {
  if (item.enclosure?.url) {
    const m = item.enclosure.type||'';
    if (isVideoType(m)) return { type:'video', url:item.enclosure.url };
    if (m.startsWith('image/')) return { type:'image', url:item.enclosure.url };
  }
  const mc = item.mediaContent||item['media:content'];
  if (mc?.$?.url) {
    const m = mc.$.type||mc.$.medium||'';
    if (isVideoType(m)||m==='video') return { type:'video', url:mc.$.url };
    return { type:'image', url:mc.$.url };
  }
  const mt = item.mediaThumbnail||item['media:thumbnail'];
  if (mt?.$?.url) return { type:'image', url:mt.$.url };
  const c = item.content||item['content:encoded']||item.summary||'';
  const vm = c.match(/<(?:video|source)[^>]+src=["']([^"']+\.(?:mp4|webm|ogg))["']/i);
  if (vm) return { type:'video', url:vm[1] };
  const im = c.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (im) return { type:'image', url:im[1] };
  return { type:null, url:null };
}

// ─── Yardımcılar ─────────────────────────────────────────────────────────────

function escapeMarkdown(t) {
  if (!t) return '';
  return String(t).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}
function cleanTitle(t) { return (t||'').replace(/\s*-\s*[^-]+$/,'').trim()||t; }

const SON_DAKIKA_KEYWORDS = ['son dakika','acil','flaş','flash','breaking'];
function isSonDakika(title, feed) {
  const lt = (title||'').toLowerCase(), ll = (feed.label||'').toLowerCase();
  return ll.includes('son dakika') || SON_DAKIKA_KEYWORDS.some(k => lt.includes(k));
}
async function tryPin(messageId) {
  try { await bot.pinChatMessage(CHANNEL_ID, messageId, { disable_notification:false }); console.log(`📌 Sabitlendi`); }
  catch (e) { console.error(`⚠️ Sabitleme başarısız: ${e.message}`); }
}

async function fetchFeed(feed) {
  try { return (await parser.parseURL(feed.url)).items||[]; }
  catch (e) { console.error(`❌ RSS hatası (${feed.source}): ${e.message}`); return []; }
}

// ─── Filtreli Kullanıcılara DM ───────────────────────────────────────────────

async function notifyFilterUsers(title, desc, url, feed) {
  for (const [chatId, u] of Object.entries(users)) {
    if (!matchesFilters(title, desc, u.filters)) continue;
    const tags = matchedTags(title, desc, u.filters);
    try {
      await bot.sendMessage(chatId,
        `🔔 Filtre eşleşmesi: ${tags}\n\n${feed.label}\n\n📰 ${cleanTitle(title)}\n\n🔗 ${url}`,
        { disable_web_page_preview:false });
    } catch(e) {
      if (e.message.includes('blocked')||e.message.includes('chat not found')) { delete users[chatId]; saveUsers(); }
    }
  }
}

// ─── Haber Yayınlama ─────────────────────────────────────────────────────────

const publishedUrls = new Set();

async function publishNextNews() {
  const feed = getActiveFeed();
  if (!feed) { console.log('ℹ️ Aktif kaynak yok.'); return; }

  console.log(`📡 ${feed.label} çekiliyor...`);
  const items = await fetchFeed(feed);
  advanceFeedIndex();

  const item = items.find(a => (a.link||a.guid) && !publishedUrls.has(a.link||a.guid) && a.title?.trim().length > 5);
  if (!item) { console.log(`ℹ️ ${feed.source} yeni haber yok.`); return; }

  const url = item.link||item.guid;
  publishedUrls.add(url);
  if (publishedUrls.size > 1000) publishedUrls.delete(publishedUrls.values().next().value);

  const title      = cleanTitle(item.title);
  const desc       = (item.contentSnippet||item.summary||'').trim();
  const pubDate    = item.pubDate ? new Date(item.pubDate).toLocaleString('tr-TR', { timeZone:'Europe/Istanbul' }) : '';
  const sonDakika  = isSonDakika(title, feed);
  const feedLabel  = sonDakika ? feed.label.replace('🗞','🚨').replace('📺','🚨') : feed.label;

  let sentMsg = null;

  if (feed.type === 'google') {
    let text = `${feedLabel}\n\n📰 ${title}\n\n`;
    if (desc?.length > 10) text += `${desc.length>250 ? desc.slice(0,250)+'...' : desc}\n\n`;
    if (pubDate) text += `🕐 ${pubDate}\n`;
    text += `📡 Kaynak: ${feed.source}\n\n🔗 ${url}`;
    try { sentMsg = await bot.sendMessage(CHANNEL_ID, text, { disable_web_page_preview:false }); console.log(`✅ [${feed.source}] ${title.slice(0,50)}`); }
    catch(e) { console.error(`❌ ${e.message}`); }
  } else {
    const media = extractMedia(item);
    let cap = `${feedLabel}\n\n📰 *${escapeMarkdown(title)}*\n\n`;
    if (desc?.length > 10) { const s = desc.length>300 ? desc.slice(0,300)+'...' : desc; cap += `${escapeMarkdown(s)}\n\n`; }
    if (pubDate) cap += `🕐 ${escapeMarkdown(pubDate)}\n`;
    cap += `📡 Kaynak: ${escapeMarkdown(feed.source)}\n\n`;
    if (url) cap += `🔗 [Haberin tamamını oku](${url})`;

    try {
      if (media.type==='video') sentMsg = await bot.sendVideo(CHANNEL_ID, media.url, { caption:cap, parse_mode:'MarkdownV2', supports_streaming:true });
      else if (media.type==='image') sentMsg = await bot.sendPhoto(CHANNEL_ID, media.url, { caption:cap, parse_mode:'MarkdownV2' });
      else sentMsg = await bot.sendMessage(CHANNEL_ID, cap, { parse_mode:'MarkdownV2', disable_web_page_preview:false });
      console.log(`✅ [${feed.source}] [${media.type||'metin'}] ${title.slice(0,50)}`);
    } catch(e) {
      console.error(`❌ Gönderme hatası: ${e.message}`);
      try { sentMsg = await bot.sendMessage(CHANNEL_ID, `${feedLabel}\n\n📰 ${title}\n\n📡 ${feed.source}\n🔗 ${url}`, { disable_web_page_preview:false }); }
      catch {}
    }
  }

  if (sonDakika && sentMsg?.message_id) await tryPin(sentMsg.message_id);
  await notifyFilterUsers(title, desc, url, feed);
}

// ─── Admin Paneli ─────────────────────────────────────────────────────────────

function isAdmin(chatId) {
  if (!ADMIN_ID) return false;
  return Number(chatId) === ADMIN_ID;
}

function intervalLabel(ms) {
  const m = ms / 60000;
  return m === Math.floor(m) ? `${m} dk` : `${m} dk`;
}

const INTERVALS = [
  { label: '1.5 dk', ms: 90000  },
  { label: '2 dk',   ms: 120000 },
  { label: '3 dk',   ms: 180000 },
  { label: '3.5 dk', ms: 210000 },
  { label: '5 dk',   ms: 300000 },
];

function buildAdminPanel() {
  const active   = RSS_FEEDS.filter(f => config.enabledFeeds.includes(f.id));
  const nextFeed = getActiveFeed();
  const curMs    = config.intervalMs;

  let text = `⚙️ *Admin Paneli*\n\n`;
  text += `⏱ Yayın aralığı: *${intervalLabel(curMs)}*\n`;
  text += `📡 Aktif kaynak: *${active.length}/${RSS_FEEDS.length}*\n`;
  text += `▶️ Sıradaki: *${nextFeed ? nextFeed.label : 'Yok'}*\n`;

  // Aralık butonları
  const intervalRow = INTERVALS.map(i => ({
    text: i.ms === curMs ? `✅ ${i.label}` : i.label,
    callback_data: `set_interval:${i.ms}`,
  }));

  // Kategori butonları (2 sütun)
  const catButtons = RSS_FEEDS.map(f => {
    const on = config.enabledFeeds.includes(f.id);
    return { text: `${on ? '✅' : '❌'} ${f.source}`, callback_data: `toggle_feed:${f.id}` };
  });
  const catRows = [];
  for (let i = 0; i < catButtons.length; i += 2) catRows.push(catButtons.slice(i, i+2));

  // Aksiyon butonları
  const actionRow = [
    { text: '⏭ Sonraki Kaynağa Geç', callback_data: 'skip_feed' },
    { text: '📰 Şimdi Yayınla',       callback_data: 'publish_now' },
  ];

  const inline_keyboard = [intervalRow, ...catRows, actionRow];
  return { text, inline_keyboard };
}

async function sendAdminPanel(chatId, messageId = null) {
  const { text, inline_keyboard } = buildAdminPanel();
  const opts = { parse_mode: 'Markdown', reply_markup: { inline_keyboard } };
  if (messageId) {
    try { await bot.editMessageText(text, { chat_id:chatId, message_id:messageId, ...opts }); }
    catch {}
  } else {
    await bot.sendMessage(chatId, text, opts);
  }
}

// ─── Bot Komutları ────────────────────────────────────────────────────────────

bot.onText(/\/start/, (msg) => {
  const u = getUser(msg.chat.id);
  u.name = msg.from?.first_name||'';
  saveUsers();
  bot.sendMessage(msg.chat.id,
    `👋 Merhaba ${u.name}!\n\n` +
    `Ben güncel Türk haberlerini takip eden bir botum.\n` +
    `Kanalda her ${intervalLabel(config.intervalMs)}'de haber yayınlıyorum.\n\n` +
    `🔔 Kişisel filtre kurarak ilgilendiğin konulardaki haberleri doğrudan buraya alabilirsin!\n\n` +
    `📌 Komutlar:\n` +
    `/filtre ekle <kelime> — Filtre ekle\n` +
    `/filtre sil <kelime> — Filtre sil\n` +
    `/filtrelerim — Filtrelerimi göster\n` +
    `/filtre temizle — Tüm filtreleri sil\n` +
    `/haber — Anında haber yayınla\n` +
    `/kaynaklar — Haber kaynakları\n` +
    `/durum — Bot durumu` +
    (isAdmin(msg.chat.id) ? '\n/admin — Yönetici paneli' : '')
  );
});

bot.onText(/\/admin/, async (msg) => {
  if (!isAdmin(msg.chat.id)) return bot.sendMessage(msg.chat.id, '⛔ Bu komut sadece yöneticilere açık.');
  await sendAdminPanel(msg.chat.id);
});

bot.onText(/\/haber/, async (msg) => {
  await bot.sendMessage(msg.chat.id, '📰 Haber çekiliyor...');
  await publishNextNews();
});

bot.onText(/\/durum/, (msg) => {
  const withFilters = Object.values(users).filter(u => u.filters.length > 0).length;
  bot.sendMessage(msg.chat.id,
    `✅ Bot aktif!\n\n📊 Yayınlanan haber: ${publishedUrls.size}\n` +
    `⏱ Yayın aralığı: ${intervalLabel(config.intervalMs)}\n` +
    `📡 Kanal: ${CHANNEL_ID}\n` +
    `📰 Aktif kaynak: ${RSS_FEEDS.filter(f=>config.enabledFeeds.includes(f.id)).length}/${RSS_FEEDS.length}\n` +
    `👥 Kayıtlı kullanıcı: ${Object.keys(users).length}\n` +
    `🔔 Filtreli kullanıcı: ${withFilters}`
  );
});

bot.onText(/\/kaynaklar/, (msg) => {
  const list = RSS_FEEDS.map((f,i) => {
    const on = config.enabledFeeds.includes(f.id);
    return `${on?'✅':'❌'} ${i+1}. ${f.label}`;
  }).join('\n');
  bot.sendMessage(msg.chat.id, `📰 Haber kaynakları:\n\n${list}`);
});

bot.onText(/\/filtre_ekle (.+)/, (msg, m) => {
  const kw = m[1].trim();
  bot.sendMessage(msg.chat.id, addFilter(msg.chat.id, kw)
    ? `✅ "${kw}" filtresi eklendi!`
    : `ℹ️ "${kw}" zaten var.`);
});
bot.onText(/\/filtre ekle (.+)/, (msg, m) => {
  const kw = m[1].trim();
  bot.sendMessage(msg.chat.id, addFilter(msg.chat.id, kw)
    ? `✅ "${kw}" filtresi eklendi!`
    : `ℹ️ "${kw}" zaten var.`);
});
bot.onText(/\/filtre_sil (.+)/, (msg, m) => {
  const kw = m[1].trim();
  bot.sendMessage(msg.chat.id, removeFilter(msg.chat.id, kw)
    ? `🗑 "${kw}" silindi.`
    : `ℹ️ "${kw}" bulunamadı.`);
});
bot.onText(/\/filtre sil (.+)/, (msg, m) => {
  const kw = m[1].trim();
  bot.sendMessage(msg.chat.id, removeFilter(msg.chat.id, kw)
    ? `🗑 "${kw}" silindi.`
    : `ℹ️ "${kw}" bulunamadı.`);
});
bot.onText(/\/filtre_temizle/, (msg) => { clearFilters(msg.chat.id); bot.sendMessage(msg.chat.id, '🗑 Filtreler temizlendi.'); });
bot.onText(/\/filtre temizle/, (msg) => { clearFilters(msg.chat.id); bot.sendMessage(msg.chat.id, '🗑 Filtreler temizlendi.'); });
bot.onText(/\/filtrelerim/,    (msg) => {
  const u = getUser(msg.chat.id);
  if (!u.filters.length) {
    return bot.sendMessage(msg.chat.id,
      '📭 Henüz filtre eklemedin.\n\n' +
      'Örnek:\n' +
      '/filtre ekle ekonomi\n' +
      '/filtre ekle deprem\n' +
      '/filtre ekle galatasaray'
    );
  }
  const list = u.filters.map((f, i) => `${i + 1}. ${f}`).join('\n');
  bot.sendMessage(msg.chat.id,
    `🔍 Aktif filtrelerin (${u.filters.length} adet):\n\n${list}\n\n` +
    `Bu kelimeleri içeren haberler sana otomatik gelecek.\n\n` +
    `Silmek için: /filtre sil <kelime>`
  );
});

// ─── Admin Panel Callback'leri ────────────────────────────────────────────────

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const msgId  = query.message.message_id;
  const data   = query.data;

  if (!isAdmin(chatId)) {
    return bot.answerCallbackQuery(query.id, { text: '⛔ Yetkisiz erişim.' });
  }

  if (data.startsWith('set_interval:')) {
    const ms = Number(data.split(':')[1]);
    config.intervalMs = ms;
    saveConfig();
    startTimer(); // yeni aralıkla yeniden başlat
    await bot.answerCallbackQuery(query.id, { text: `✅ Aralık ${intervalLabel(ms)} olarak ayarlandı!` });
    await sendAdminPanel(chatId, msgId);

  } else if (data.startsWith('toggle_feed:')) {
    const id  = data.split(':')[1];
    const idx = config.enabledFeeds.indexOf(id);
    if (idx === -1) {
      config.enabledFeeds.push(id);
      await bot.answerCallbackQuery(query.id, { text: '✅ Kaynak açıldı.' });
    } else {
      if (config.enabledFeeds.length <= 1) {
        return bot.answerCallbackQuery(query.id, { text: '⚠️ En az 1 kaynak aktif olmalı!' });
      }
      config.enabledFeeds.splice(idx, 1);
      await bot.answerCallbackQuery(query.id, { text: '❌ Kaynak kapatıldı.' });
    }
    config.feedIndex = 0;
    saveConfig();
    await sendAdminPanel(chatId, msgId);

  } else if (data === 'skip_feed') {
    advanceFeedIndex();
    const next = getActiveFeed();
    await bot.answerCallbackQuery(query.id, { text: `⏭ Sonraki: ${next?.label || 'Yok'}` });
    await sendAdminPanel(chatId, msgId);

  } else if (data === 'publish_now') {
    await bot.answerCallbackQuery(query.id, { text: '📰 Haber yayınlanıyor...' });
    await publishNextNews();
    await sendAdminPanel(chatId, msgId);
  }
});

// ─── Başlat ──────────────────────────────────────────────────────────────────

console.log('🚀 Telegram Haber Botu başlatılıyor...');
console.log(`📡 Kanal: ${CHANNEL_ID}`);
console.log(`⏱ Aralık: ${intervalLabel(config.intervalMs)}`);
console.log(`🔑 Admin ID: ${ADMIN_ID || 'Ayarlı değil — ADMIN_ID ekleyin'}`);

publishNextNews();
startTimer();

console.log('✅ Bot çalışıyor!');
