// Telegram import: the bot collects images posted in the owner's own Telegram group or channel (or
// forwarded to it in a private chat), and the admin turns them into chapters. Files are referenced by
// their Telegram file_id, so nothing is downloaded or re-uploaded.
//
// Telegram only delivers *new* messages to a bot: it can't read a chat's history. Older chapters have
// to be forwarded to the bot. Only chats an admin has allowed are collected.
const crypto = require('node:crypto');
const db = require('./db');
const storage = require('./storage');

const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const POLLING = process.env.TELEGRAM_POLLING === '1';
const MODE = !storage.HAS_BOT ? 'off' : POLLING ? 'polling' : PUBLIC_URL ? 'webhook' : 'off';
const WEBHOOK_PATH = '/telegram/webhook';
const SECRET = crypto.createHash('sha256').update(`poornhwa-webhook:${storage.TOKEN}`).digest('hex');
const UPDATES = ['message', 'channel_post', 'my_chat_member'];
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

const state = { mode: MODE, error: '', bot: null };

// ---------- receiving updates ----------
function verify(token) {
  const a = Buffer.from(String(token || ''));
  const b = Buffer.from(SECRET);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function chatTitle(chat) {
  if (chat.title) return chat.title;
  const name = [chat.first_name, chat.last_name].filter(Boolean).join(' ');
  return `${name || 'Private chat'}${chat.username ? ` (@${chat.username})` : ''}`;
}

async function upsertSource(chat) {
  const r = await db.one(`INSERT INTO tg_sources (chat_id, title, type) VALUES ($1, $2, $3)
    ON CONFLICT (chat_id) DO UPDATE SET title = EXCLUDED.title, type = EXCLUDED.type, last_seen = now()
    RETURNING status`, [chat.id, chatTitle(chat).slice(0, 200), chat.type || '']);
  return r.status;
}

/** The image files in a message (a photo, or an image sent as a file). */
function extract(msg) {
  if (Array.isArray(msg.photo) && msg.photo.length) {
    const sizes = msg.photo;
    const big = sizes[sizes.length - 1];
    const small = sizes.find((p) => Math.max(p.width, p.height) >= 320) || big;
    return [{ kind: 'photo', file_id: big.file_id, file_unique_id: big.file_unique_id, thumb_file_id: small.file_id,
      mime: 'image/jpeg', size: big.file_size ?? null, width: big.width, height: big.height, file_name: '' }];
  }
  const d = msg.document;
  if (d && IMAGE_MIMES.has(d.mime_type)) {
    return [{ kind: 'document', file_id: d.file_id, file_unique_id: d.file_unique_id, thumb_file_id: (d.thumbnail || d.thumb)?.file_id || null,
      mime: d.mime_type, size: d.file_size ?? null, width: null, height: null, file_name: String(d.file_name || '').slice(0, 200) }];
  }
  return [];
}

async function handleUpdate(u) {
  if (u.my_chat_member) {
    // The bot was added to (or removed from) a chat: list it so the admin can allow it.
    await upsertSource(u.my_chat_member.chat);
    return;
  }
  const msg = u.message || u.channel_post;
  if (!msg?.chat) return;
  if (msg.migrate_to_chat_id) {
    // A group became a supergroup and got a new id: carry its approval over.
    await db.q(`INSERT INTO tg_sources (chat_id, title, type, status)
      SELECT $2, title, 'supergroup', status FROM tg_sources WHERE chat_id = $1 ON CONFLICT (chat_id) DO NOTHING`, [msg.chat.id, msg.migrate_to_chat_id]);
    return;
  }
  const status = await upsertSource(msg.chat);
  if (status !== 'allowed') return;
  if (msg.chat.type === 'private' && /^\/start\b/.test(msg.text || '')) {
    await storage.tg('sendMessage', { chat_id: msg.chat.id, text: 'Forward chapter pages here (as files keeps full quality). They’ll wait in Backstage → Telegram until you import them.' }).catch(() => {});
    return;
  }
  const items = extract(msg);
  if (!items.length) return;
  for (const it of items) {
    await db.q(`INSERT INTO tg_inbox (chat_id, message_id, media_group_id, file_id, file_unique_id, thumb_file_id, kind, mime, size, width, height, file_name, caption, posted_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, to_timestamp($14))
      ON CONFLICT (chat_id, message_id, file_unique_id) DO NOTHING`,
    [msg.chat.id, msg.message_id, msg.media_group_id || null, it.file_id, it.file_unique_id, it.thumb_file_id, it.kind, it.mime, it.size,
      it.width, it.height, it.file_name, String(msg.caption || '').slice(0, 1000), msg.date || Math.floor(Date.now() / 1000)]);
  }
}

// ---------- connecting ----------
async function connect() {
  state.error = '';
  if (MODE === 'off') return;
  try {
    state.bot = await storage.tg('getMe', {});
    if (MODE === 'webhook') {
      await storage.tg('setWebhook', { url: `${PUBLIC_URL}${WEBHOOK_PATH}`, secret_token: SECRET, allowed_updates: UPDATES });
    } else {
      await storage.tg('deleteWebhook', {});
      if (!polling) poll();
    }
  } catch (e) {
    state.error = e.message;
    console.error(`Telegram import: ${e.message}`);
  }
}

let polling = false;
async function poll() {
  polling = true;
  console.warn('Telegram import: polling for updates. This removes the webhook, so don’t use the production bot locally.');
  let offset = 0;
  while (polling) {
    try {
      const updates = await storage.tg('getUpdates', { offset, timeout: 50, allowed_updates: UPDATES });
      for (const u of updates) {
        offset = u.update_id + 1;
        await handleUpdate(u).catch((e) => console.error(`Telegram update failed: ${e.message}`));
      }
      state.error = '';
    } catch (e) {
      state.error = e.message;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
const stop = () => { polling = false; };

async function info() {
  const out = { mode: MODE, error: state.error, bot: state.bot?.username || '', webhook: null, publicUrl: PUBLIC_URL };
  if (MODE === 'webhook') {
    try {
      const w = await storage.tg('getWebhookInfo', {});
      out.webhook = { ok: w.url === `${PUBLIC_URL}${WEBHOOK_PATH}`, pending: w.pending_update_count || 0, lastError: w.last_error_message || '', lastErrorAt: w.last_error_date || 0 };
    } catch (e) { out.error = e.message; }
  }
  return out;
}

// ---------- grouping into chapters ----------
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const CH_RE = /(?:\bch(?:apter|\.)?|\bep(?:isode|\.)?|\bpart|#)\s*[:.\-]?\s*(\d+(?:\.\d+)?)/i;

function parseCaption(caption, series) {
  const m = CH_RE.exec(caption || '');
  const n = norm(caption);
  let best = null;
  for (const s of series) {
    const t = norm(s.title);
    if (t && n.includes(t) && (!best || t.length > norm(best.title).length)) best = s;
  }
  return { number: m ? Number(m[1]) : null, seriesId: best?.id ?? null };
}

/** Pending images, grouped into likely chapters. A new batch starts at a new chat, a caption naming a
 *  different chapter, or a pause of more than 30 minutes between posts. */
async function batches(status = 'new') {
  const [rows, series] = await Promise.all([
    db.all(`SELECT i.*, s.title AS source_title FROM tg_inbox i JOIN tg_sources s ON s.chat_id = i.chat_id
      WHERE i.status = $1 ORDER BY i.chat_id, i.message_id, i.id LIMIT 3000`, [status]),
    db.all(`SELECT s.id, s.slug, s.title, coalesce((SELECT max(number) FROM chapters c WHERE c.series_id = s.id), 0) AS last
      FROM series s ORDER BY lower(s.title)`),
  ]);
  const out = [];
  let cur = null;
  for (const r of rows) {
    const cap = r.caption ? parseCaption(r.caption, series) : { number: null, seriesId: null };
    const gap = cur ? Date.parse(r.posted_at) - Date.parse(cur.last) : 0;
    const startsNew = !cur || cur.chat_id !== r.chat_id || gap > 30 * 60 * 1000
      || (cap.number != null && (cur.number == null ? cur.items.length > 0 : cap.number !== cur.number))
      || (cap.seriesId != null && cur.seriesId != null && cap.seriesId !== cur.seriesId);
    if (startsNew) {
      cur = { chat_id: r.chat_id, source: r.source_title, items: [], captions: [], number: null, seriesId: null, first: r.posted_at, last: r.posted_at };
      out.push(cur);
    }
    cur.items.push(r);
    cur.last = r.posted_at;
    if (r.caption && !cur.captions.includes(r.caption)) cur.captions.push(r.caption);
    if (cap.number != null && cur.number == null) cur.number = cap.number;
    if (cap.seriesId != null && cur.seriesId == null) cur.seriesId = cap.seriesId;
  }
  for (const b of out) {
    const s = series.find((x) => x.id === b.seriesId);
    b.suggestedNumber = b.number ?? (s ? Math.floor(s.last) + 1 : '');
    b.tooBig = b.items.filter((i) => i.size && i.size > storage.TG_MAX_DOWNLOAD).length;
  }
  return { batches: out, series };
}

/** Creates a chapter from inbox items, in posting order. Throws an Error with a user-facing message. */
async function importChapter({ seriesId, number, title, itemIds }) {
  const s = await db.one('SELECT id, slug FROM series WHERE id = $1', [seriesId]);
  if (!s) throw new Error('Choose a series.');
  if (!Number.isFinite(number) || number < 0) throw new Error('Enter a valid chapter number.');
  const ids = [...new Set(itemIds.map(Number).filter(Number.isInteger))];
  if (!ids.length) throw new Error('Select at least one page.');
  if (await db.one('SELECT 1 FROM chapters WHERE series_id = $1 AND number = $2', [s.id, number])) {
    throw new Error(`Chapter ${number} already exists in that series.`);
  }
  let pages = 0;
  try {
    await db.tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM tg_inbox WHERE id = ANY($1::int[]) AND status = 'new'
      ORDER BY chat_id, message_id, id FOR UPDATE`, [ids]);
    if (rows.length !== ids.length) throw new Error('Some of those pages were already imported or dismissed. Reload the page.');
    const big = rows.filter((r) => r.size && r.size > storage.TG_MAX_DOWNLOAD);
    if (big.length) throw new Error(`${big.length} file(s) are over 20 MB, which bots can’t download. Re-post them smaller.`);
    const mediaIds = await storage.insertTelegramRefs(c, rows);
    const ch = await c.query('INSERT INTO chapters (series_id, number, title) VALUES ($1, $2, $3) RETURNING id', [s.id, number, String(title || '').trim().slice(0, 200)]);
    await c.query('INSERT INTO pages (chapter_id, idx, file) SELECT $1, i - 1, f FROM unnest($2::text[]) WITH ORDINALITY AS t(f, i)', [ch.rows[0].id, mediaIds]);
    await c.query(`UPDATE tg_inbox SET status = 'used' WHERE id = ANY($1::int[])`, [ids]);
    await c.query('UPDATE series SET updated_at = now() WHERE id = $1', [s.id]);
    pages = rows.length;
    });
  } catch (e) {
    if (e.code === '23505') throw new Error(`Chapter ${number} already exists in that series.`);
    throw e;
  }
  return { slug: s.slug, pages };
}

module.exports = { MODE, WEBHOOK_PATH, verify, handleUpdate, connect, stop, info, batches, importChapter, parseCaption };
