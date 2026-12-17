// Image storage. Two drivers:
//   telegram: files are posted as documents to a private Telegram channel by a bot. The database keeps
//             the Telegram file_id, and /media/<id> streams the file back through this server.
//   local:    files are kept in UPLOADS_DIR. For development only; Render's free disk is wiped on restart.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const db = require('./db');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHANNEL = process.env.TELEGRAM_CHANNEL_ID || '';
const API = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
const UPLOADS = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');
const DRIVER = TOKEN && CHANNEL ? 'telegram' : 'local';
// The public Bot API only lets bots download files up to 20 MB.
const MAX_FILE_BYTES = DRIVER === 'telegram' && !process.env.TELEGRAM_API_BASE ? 20 * 1024 * 1024 : 50 * 1024 * 1024;

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'image/svg+xml': '.svg' };
const newId = () => crypto.randomBytes(12).toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- small LRU caches ----------
class LRU {
  constructor({ maxItems = Infinity, maxBytes = Infinity } = {}) { Object.assign(this, { maxItems, maxBytes, bytes: 0, map: new Map() }); }
  get(k) { const v = this.map.get(k); if (v !== undefined) { this.map.delete(k); this.map.set(k, v); } return v; }
  set(k, v, size = 0) {
    this.delete(k);
    if (size > this.maxBytes) return;
    this.map.set(k, { v, size });
    this.bytes += size;
    while (this.map.size > this.maxItems || this.bytes > this.maxBytes) this.delete(this.map.keys().next().value);
  }
  delete(k) { const e = this.map.get(k); if (e) { this.bytes -= e.size; this.map.delete(k); } }
}
const metaCache = new LRU({ maxItems: 20000 });
const pathCache = new LRU({ maxItems: 20000 }); // Telegram file_path, valid for at least an hour
const byteCache = new LRU({ maxBytes: (Number(process.env.MEDIA_CACHE_MB) || 64) * 1024 * 1024 });
const inflight = new Map();

// ---------- Telegram Bot API ----------
async function tg(method, body) {
  for (let attempt = 0; ; attempt++) {
    let res; let json;
    try {
      res = await fetch(`${API}/bot${TOKEN}/${method}`, {
        method: 'POST',
        body: body instanceof FormData ? body : JSON.stringify(body),
        headers: body instanceof FormData ? undefined : { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(120_000),
      });
      json = await res.json();
    } catch (e) {
      if (attempt < 4) { await sleep(1000 * 2 ** attempt); continue; }
      throw new Error(`Telegram ${method} failed: ${e.message}`);
    }
    if (json.ok) return json.result;
    if (json.error_code === 429 && attempt < 8) {
      // Flood control: Telegram says how long to wait.
      await sleep(((json.parameters?.retry_after ?? 5) + 0.5) * 1000);
      continue;
    }
    if (res.status >= 500 && attempt < 4) { await sleep(1000 * 2 ** attempt); continue; }
    const err = new Error(`Telegram ${method}: ${json.description || res.status}`);
    err.code = json.error_code;
    throw err;
  }
}

async function tgUpload(files) {
  const form = new FormData();
  form.set('chat_id', CHANNEL);
  form.set('disable_notification', 'true');
  for (const [i, f] of files.entries()) {
    form.set(`f${i}`, await fs.openAsBlob(f.path, { type: f.mime }), `${i}${EXT[f.mime] || ''}`);
  }
  let messages;
  if (files.length === 1) {
    form.set('document', form.get('f0'), `0${EXT[files[0].mime] || ''}`);
    form.delete('f0');
    form.set('disable_content_type_detection', 'true');
    messages = [await tg('sendDocument', form)];
  } else {
    form.set('media', JSON.stringify(files.map((_, i) => ({ type: 'document', media: `attach://f${i}`, disable_content_type_detection: true }))));
    messages = await tg('sendMediaGroup', form);
  }
  return messages.map((m) => {
    const doc = m.document || m.animation || m.video || m.sticker || (m.photo && m.photo[m.photo.length - 1]);
    if (!doc) throw new Error('Telegram returned a message without a file.');
    return { file_id: doc.file_id, message_id: m.message_id, size: doc.file_size };
  });
}

async function tgFilePath(fileId, fresh = false) {
  if (!fresh) {
    const hit = pathCache.get(fileId);
    if (hit && hit.v.exp > Date.now()) return hit.v.path;
  }
  const f = await tg('getFile', { file_id: fileId });
  pathCache.set(fileId, { path: f.file_path, exp: Date.now() + 50 * 60 * 1000 });
  return f.file_path;
}

async function tgDownload(fileId) {
  let res = await fetch(`${API}/file/bot${TOKEN}/${await tgFilePath(fileId)}`, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404 || res.status === 400) {
    // The cached file_path expired: ask Telegram for a new one.
    res = await fetch(`${API}/file/bot${TOKEN}/${await tgFilePath(fileId, true)}`, { signal: AbortSignal.timeout(60_000) });
  }
  if (!res.ok) throw new Error(`Telegram file download failed: ${res.status}`);
  return res;
}

// ---------- public API ----------

/**
 * Stores files and returns their media ids, in the same order.
 * @param {{path: string, mime: string}[]} files  temporary files (deleted afterwards)
 * @param {(done: number, total: number) => void} [onProgress]
 */
async function putMany(files, onProgress) {
  const ids = [];
  try {
    if (DRIVER === 'telegram') {
      for (let i = 0; i < files.length; i += 10) {
        const chunk = files.slice(i, i + 10);
        const sent = await tgUpload(chunk);
        const chunkIds = chunk.map(() => newId());
        await db.q(`INSERT INTO media (id, driver, tg_file_id, tg_message_id, mime, size)
          SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::bigint[], $5::text[], $6::int[])`,
        [chunkIds, chunk.map(() => 'telegram'), sent.map((s) => s.file_id), sent.map((s) => s.message_id), chunk.map((f) => f.mime), sent.map((s) => s.size ?? null)]);
        ids.push(...chunkIds);
        onProgress?.(ids.length, files.length);
      }
    } else {
      await fsp.mkdir(UPLOADS, { recursive: true });
      for (const f of files) {
        const id = newId();
        const rel = `${id}${EXT[f.mime] || ''}`;
        await fsp.copyFile(f.path, path.join(UPLOADS, rel));
        const { size } = await fsp.stat(f.path);
        await db.q('INSERT INTO media (id, driver, local_path, mime, size) VALUES ($1, $2, $3, $4, $5)', [id, 'local', rel, f.mime, size]);
        ids.push(id);
      }
    }
  } catch (e) {
    await remove(ids).catch(() => {});
    throw e;
  } finally {
    await Promise.all(files.map((f) => fsp.rm(f.path, { force: true })));
  }
  return ids;
}

const put = async (file) => (await putMany([file]))[0];

/** Deletes media rows and, best effort, the underlying files or channel messages. */
async function remove(ids) {
  ids = ids.filter(Boolean);
  if (!ids.length) return;
  const rows = await db.all('DELETE FROM media WHERE id = ANY($1::text[]) AND id NOT IN (SELECT file FROM pages) RETURNING *', [ids]);
  for (const r of rows) { metaCache.delete(r.id); byteCache.delete(r.id); }
  const tgMsgs = rows.filter((r) => r.driver === 'telegram' && r.tg_message_id).map((r) => Number(r.tg_message_id));
  for (let i = 0; i < tgMsgs.length; i += 100) {
    await tg('deleteMessages', { chat_id: CHANNEL, message_ids: tgMsgs.slice(i, i + 100) })
      .catch((e) => console.warn(`Could not delete Telegram messages: ${e.message}`));
  }
  await Promise.all(rows.filter((r) => r.local_path).map((r) => fsp.rm(path.join(UPLOADS, r.local_path), { force: true })));
}

async function meta(id) {
  const hit = metaCache.get(id);
  if (hit) return hit.v;
  const row = await db.one('SELECT id, driver, tg_file_id, local_path, mime, size FROM media WHERE id = $1', [id]);
  if (row) metaCache.set(id, row);
  return row;
}

/** Express handler body for GET /media/:id */
async function serve(req, res) {
  const id = String(req.params.id || '').replace(/\.[a-z0-9]+$/i, '');
  if (!/^[\w-]{8,40}$/.test(id)) return res.status(404).end();
  const m = await meta(id);
  if (!m) return res.status(404).end();
  const etag = `"${id}"`;
  res.set({ 'Cache-Control': 'private, max-age=31536000, immutable', ETag: etag, 'Content-Type': m.mime });
  if (req.headers['if-none-match'] === etag) return res.status(304).end();

  if (m.driver === 'local') return res.sendFile(path.join(UPLOADS, m.local_path), { headers: { 'Content-Type': m.mime } });

  const cached = byteCache.get(id);
  if (cached) return res.end(cached.v);

  // Small files are buffered so repeat views come from memory; big ones are streamed.
  if (m.size && m.size <= 6 * 1024 * 1024) {
    if (!inflight.has(id)) {
      inflight.set(id, tgDownload(m.tg_file_id)
        .then(async (r) => { const buf = Buffer.from(await r.arrayBuffer()); byteCache.set(id, buf, buf.length); return buf; })
        .finally(() => inflight.delete(id)));
    }
    const buf = await inflight.get(id);
    res.set('Content-Length', buf.length);
    return res.end(buf);
  }
  const r = await tgDownload(m.tg_file_id);
  if (r.headers.get('content-length')) res.set('Content-Length', r.headers.get('content-length'));
  Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
}

/**
 * Adds media rows that point at files already on Telegram (for example pages posted in the owner's
 * group). Nothing is uploaded, and no tg_message_id is kept, so deleting a chapter never deletes the
 * original posts. Runs inside the caller's transaction.
 * @param {import('pg').PoolClient} client
 * @param {{file_id: string, mime: string, size: number|null}[]} files
 */
async function insertTelegramRefs(client, files) {
  const ids = files.map(() => newId());
  await client.query(`INSERT INTO media (id, driver, tg_file_id, mime, size)
    SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::int[])`,
  [ids, files.map(() => 'telegram'), files.map((f) => f.file_id), files.map((f) => f.mime), files.map((f) => f.size ?? null)]);
  return ids;
}

/** Downloads a (small) Telegram file by file_id, with the in-memory cache. Used for admin previews. */
async function telegramFile(fileId) {
  const key = `tg:${fileId}`;
  const hit = byteCache.get(key);
  if (hit) return hit.v;
  if (!inflight.has(key)) {
    inflight.set(key, tgDownload(fileId)
      .then(async (r) => { const buf = Buffer.from(await r.arrayBuffer()); byteCache.set(key, buf, buf.length); return buf; })
      .finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

/** Checks the bot can post to the channel. Returns a short status string. */
async function check() {
  if (DRIVER === 'local') return `local disk (${UPLOADS})`;
  const me = await tg('getMe', {});
  const chat = await tg('getChat', { chat_id: CHANNEL });
  const member = await tg('getChatMember', { chat_id: CHANNEL, user_id: me.id });
  if (member.status !== 'administrator' || member.can_post_messages === false) {
    throw new Error(`@${me.username} must be an admin of “${chat.title}” with permission to post messages.`);
  }
  return `Telegram channel “${chat.title}” via @${me.username}`;
}

// The Telegram download limit applies to imported files too (they're served through the Bot API).
const TG_MAX_DOWNLOAD = process.env.TELEGRAM_API_BASE ? Infinity : 20 * 1024 * 1024;

module.exports = { DRIVER, MAX_FILE_BYTES, TG_MAX_DOWNLOAD, HAS_BOT: !!TOKEN, TOKEN, tg, put, putMany, remove, serve, check, insertTelegramRefs, telegramFile };
