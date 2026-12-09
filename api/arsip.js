/**
 * Arsip bersama bawaan deploy — Vercel Function (`/api/arsip`).
 *
 * KENAPA ADA
 * Selama ini arsip hanya bisa "online" kalau admin menekan Hubungkan Drive,
 * membuat OAuth Client di Google Cloud, lalu menyimpan token di peramban. Itu
 * terlalu ribet untuk pengawas: HP baru hanya melihat data contoh. Fungsi ini
 * membuat penyimpanan bersama langsung tersedia di alamat situs itu sendiri,
 * sehingga HP mana pun yang membuka tautan sekolah membaca arsip yang sama.
 *
 * CARA PAKAI
 *   GET  /api/arsip                 → { ok, sudahAda, savedAt, dokumen }
 *   GET  /api/arsip?id=<arsip>      → payload arsip JSON (dibaca peramban mana pun)
 *   PUT  /api/arsip?id=<arsip>      → simpan arsip (butuh kunci bila ARSIP_SECRET diisi)
 *
 * PENYIMPANAN
 * - Bila environment Vercel Blob tersedia (`BLOB_READ_WRITE_TOKEN`), arsip
 *   disimpan di Blob dan bertahan permanen.
 * - Bila tidak, dipakai penyimpanan sementara fungsi (`/tmp`): arsip tetap bisa
 *   dibaca semua perangkat, tetapi bisa hilang saat fungsi didaur ulang. Panel
 *   status menyebutkan mode ini supaya tidak menipu pengguna.
 * - Pilihan lain: `ARSIP_URL` / `ARSIP_SECRET` — bila diisi, fungsi ini menjadi
 *   proksi tipis ke penyimpanan sekolah sendiri (Cloudflare Worker / server Node).
 *
 * KEAMANAN
 * - Membaca terbuka. Menulis terbuka juga kecuali `ARSIP_SECRET` diisi: kunci
 *   itu lalu wajib dikirim sebagai header `X-Archive-Key` (aplikasi memakai
 *   kolom "Kunci akses" untuk itu).
 * - Membaca terbuka agar pengawas cukup membuka tautan sekolah.
 */

const MAX_BYTES = 4_000_000;
const DEFAULT_KEY = 'sekolah';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Archive-Key',
  'Access-Control-Max-Age': '86400',
};

function archiveKey(value) {
  return String(value || DEFAULT_KEY)
    .replace(/[^a-z0-9-]/gi, '')
    .slice(0, 64) || DEFAULT_KEY;
}

function json(res, status, body, extra = {}) {
  res.statusCode = status;
  for (const [k, v] of Object.entries({ ...CORS, 'Content-Type': 'application/json; charset=utf-8', ...extra })) {
    res.setHeader(k, v);
  }
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Vercel Blob (opsional). Dipakai lewat REST agar tanpa dependensi tambahan. */
function blobConfig() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return null;
  const storeId = process.env.BLOB_STORE_ID || '';
  return { token, storeId };
}

function blobUrl(storeId, key) {
  const host = storeId
    ? `${storeId}.public.blob.vercel-storage.com`
    : 'blob.vercel-storage.com';
  return `https://${host}/${encodeURIComponent(`arsip/${key}.json`)}`;
}

async function blobRead(key) {
  const cfg = blobConfig();
  if (!cfg) return null;
  // Blob publik bisa dibaca tanpa token; bila store privat, token dipakai.
  const res = await fetch(blobUrl(cfg.storeId, key), {
    headers: { Authorization: `Bearer ${cfg.token}` },
    cache: 'no-store',
  }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.text();
}

async function blobWrite(key, body) {
  const cfg = blobConfig();
  if (!cfg) return false;
  const res = await fetch(blobUrl(cfg.storeId, key), {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      'x-content-type': 'application/json',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
      'cache-control': 'max-age=0',
    },
    body,
  }).catch(() => null);
  return Boolean(res && res.ok);
}

/** Penyimpanan sementara: bertahan selama instance fungsi hidup. */
const memory = globalThis.__ADM_PKKS_ARGSIP__ || (globalThis.__ADM_PKKS_ARGSIP__ = new Map());

async function fsRead(key) {
  try {
    const { readFile } = await import('node:fs/promises');
    return await readFile(`/tmp/arsip-${key}.json`, 'utf8');
  } catch {
    return null;
  }
}

async function fsWrite(key, body) {
  try {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(`/tmp/arsip-${key}.json`, body, 'utf8');
    return true;
  } catch {
    return false;
  }
}

async function readArchive(key) {
  const raw = (await blobRead(key)) ?? memory.get(key) ?? (await fsRead(key));
  return raw || null;
}

async function writeArchive(key, body) {
  memory.set(key, body);
  const persisted = await blobWrite(key, body);
  if (!persisted) await fsWrite(key, body);
  return { persisted, mode: persisted ? 'blob' : 'sementara' };
}

function summarize(raw) {
  try {
    const data = JSON.parse(raw);
    const state = data?.state ?? data;
    return {
      sekolah: state?.profile?.schoolName || '—',
      npsn: state?.profile?.npsn || '—',
      dokumen: Array.isArray(state?.docs) ? state.docs.length : 0,
      guru: Array.isArray(state?.teachers) ? state.teachers.length : 0,
      savedAt: data?.savedAt || null,
    };
  } catch {
    return { sekolah: '—', dokumen: 0, savedAt: null };
  }
}

/** Mode proksi: penyimpanan sekolah sendiri (Worker / server Node). */
function proxyTarget(key) {
  const base = process.env.ARSIP_URL;
  if (!base) return null;
  try {
    const u = new URL(base);
    u.searchParams.set('kelas', key);
    return u.toString();
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return json(res, 204, '');

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const key = archiveKey(url.searchParams.get('id') || url.searchParams.get('kelas'));
  const secret = (process.env.ARSIP_SECRET || '').trim();

  const proxy = proxyTarget(key);
  if (proxy) {
    const outbound = await fetch(proxy, {
      method: req.method === 'PUT' ? 'PUT' : 'GET',
      headers:
        req.method === 'PUT'
          ? { 'Content-Type': 'application/json', ...(secret ? { 'X-Archive-Key': secret } : {}) }
          : {},
      body: req.method === 'PUT' ? await readBody(req) : undefined,
      cache: 'no-store',
    }).catch(() => null);
    if (!outbound) return json(res, 502, { error: 'Penyimpanan sekolah tidak dapat dihubungi.' });
    const text = await outbound.text();
    return json(res, outbound.status, text || '{}');
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const raw = await readArchive(key);
    if (url.searchParams.get('status')) {
      return json(res, 200, {
        ok: true,
        sudahAda: Boolean(raw),
        mode: blobConfig() ? 'blob' : 'sementara',
        ...(raw ? summarize(raw) : {}),
      });
    }
    if (!raw) return json(res, 404, { error: 'Arsip belum ada.' });
    return json(res, 200, raw, { 'Cache-Control': 'no-store' });
  }

  if (req.method === 'PUT') {
    // Tanpa ARSIP_SECRET, siapa pun yang memegang tautan sekolah boleh
    // menyimpan — sama seperti mode Drive "siapa pun yang punya tautan".
    // Isi ARSIP_SECRET bila arsip harus terkunci untuk penulisan.
    const given = String(req.headers['x-archive-key'] || '');
    if (secret && given !== secret) {
      return json(res, 403, { error: 'Kunci arsip tidak cocok.' });
    }
    let body;
    try {
      body = await readBody(req);
      const parsed = JSON.parse(body);
      if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
    } catch (err) {
      return json(res, String(err?.message) === 'too large' ? 413 : 400, { error: 'Isi arsip tidak valid.' });
    }
    const saved = await writeArchive(key, body);
    return json(res, 200, { ok: true, savedAt: new Date().toISOString(), bytes: body.length, mode: saved.mode });
  }

  return json(res, 405, { error: 'Metode tidak didukung.' });
}
