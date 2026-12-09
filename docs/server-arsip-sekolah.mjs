/**
 * Server arsip bersama — versi Node.js (tanpa PHP, tanpa Google Cloud).
 *
 * Untuk sekolah/dinas yang punya VPS, server kantor, atau hosting yang hanya
 * mendukung Node. Protokolnya sama persis dengan Cloudflare Worker & PHP di
 * aplikasi: GET `?kelas=<kunci>` untuk membaca, PUT dengan header
 * `X-Archive-Key` untuk menyimpan, plus panel baca-saja di alamat dasar.
 *
 * MENJALANKAN
 *   ARSIP_SECRET="rahasia-panjang" NAMA_SEKOLAH="SD Negeri Klumprit 04" \
 *     node docs/server-arsip-sekolah.mjs
 *
 * Variabel lingkungan:
 *   PORT           (default 8787)
 *   ARSIP_SECRET   kunci tulis (wajib agar PUT diterima)
 *   ARSIP_DIR      folder penyimpanan JSON (default ./data)
 *   BACA_PUBLIK    "0" bila arsip tidak boleh dibaca tanpa kunci (default publik)
 *   NAMA_SEKOLAH   judul pada panel
 *
 * Setelah berjalan, alamatnya (mis. http://IP-server:8787 atau
 * https://arsip.sekolah.sch.id lewat reverse proxy) diisi di
 * Pengaturan → Data & cadangan → Penyimpanan bersama → Database / API sendiri.
 */
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.ARSIP_SECRET || '';
const DIR = resolve(process.env.ARSIP_DIR || 'data');
const BACA_PUBLIK = process.env.BACA_PUBLIK !== '0';
const NAMA_SEKOLAH = process.env.NAMA_SEKOLAH || 'Arsip sekolah';
const MAX_BYTES = 4_000_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Archive-Key',
  'Access-Control-Max-Age': '86400',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const keyOf = (url) =>
  ((url.searchParams.get('kelas') || 'default').replace(/[^a-z0-9-]/gi, '') || 'default').slice(0, 64);

const fileOf = (key) => join(DIR, `arsip-${key}.json`);

function summarize(raw) {
  try {
    const data = JSON.parse(raw);
    const state = data?.state ?? data;
    const docs = Array.isArray(state?.docs) ? state.docs : [];
    return {
      sekola: undefined,
      sekolah: state?.profile?.schoolName || '—',
      npsn: state?.profile?.npsn || '—',
      kepsek: state?.profile?.kepalaSekolah || '—',
      dokumen: docs.length,
      guru: Array.isArray(state?.teachers) ? state.teachers.length : 0,
      disimpan: data?.savedAt || null,
    };
  } catch {
    return { sekolah: '—', dokumen: 0 };
  }
}

function halaman(isi) {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(NAMA_SEKOLAH)}</title>
<style>
 body{margin:0;padding:28px 18px;font:16px/1.55 system-ui,sans-serif;background:#f6f8f7;color:#10201d}
 main{max-width:760px;margin:0 auto}h1{font-size:23px;margin:0 0 6px}p.sub{color:#5b6b67;font-size:14px;margin:0 0 20px}
 .card{background:#fff;border:1px solid #dfe9e6;border-radius:14px;padding:16px 20px;margin-bottom:14px}
 .card h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#0f766e;margin:0 0 10px}
 code{background:#eef4f2;border-radius:6px;padding:1px 6px;font-size:13px}li{margin:6px 0}
</style></head><body><main>${isi}</main></body></html>`;
}

async function simpanJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const send = (status, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(status, { ...CORS, 'Content-Type': type, ...extra });
    res.end(body);
  };

  if (req.method === 'OPTIONS') return send(204, '');
  await mkdir(DIR, { recursive: true });

  const key = keyOf(url);
  const authed = Boolean(SECRET) && req.headers['x-archive-key'] === SECRET;

  // Panel baca-saja di alamat dasar.
  if (req.method === 'GET' && !url.searchParams.get('kelas')) {
    const items = [];
    for (const name of await readdir(DIR).catch(() => [])) {
      if (!name.startsWith('arsip-') || !name.endsWith('.json')) continue;
      const info = await stat(join(DIR, name));
      const k = name.slice(6, -5);
      items.push(
        `<li><code>${esc(k)}</code> · ${info.size.toLocaleString('id-ID')} bita · ` +
          `${esc(info.mtime.toISOString())} · <a href="?kelas=${encodeURIComponent(k)}&unduh=1">unduh</a> · ` +
          `<a href="?kelas=${encodeURIComponent(k)}&ringkas=1">ringkasan</a></li>`,
      );
    }
    return send(
      200,
      halaman(
        `<h1>${esc(NAMA_SEKOLAH)}</h1>
         <p class="sub">Panel baca-saja arsip sekolah.</p>
         <div class="card"><h2>Arsip tersimpan</h2>${items.length ? `<ul>${items.join('')}</ul>` : '<p>Belum ada arsip.</p>'}</div>
         <div class="card"><h2>Alamat untuk aplikasi</h2><p><code>${esc(url.origin)}</code></p></div>`,
      ),
      'text/html; charset=utf-8',
    );
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!BACA_PUBLIK && !authed) return send(403, '{"error":"forbidden"}');
    let body;
    try {
      body = await readFile(fileOf(key), 'utf8');
    } catch {
      return send(404, '{}');
    }
    if (url.searchParams.get('ringkas')) return send(200, JSON.stringify(summarize(body)));
    if (url.searchParams.get('unduh')) {
      return send(200, body, 'application/json; charset=utf-8', {
        'Content-Disposition': `attachment; filename="arsip-${key}.json"`,
      });
    }
    return send(200, body);
  }

  if (req.method === 'PUT') {
    if (!authed) return send(403, '{"error":"forbidden"}');
    let body;
    try {
      body = await simpanJson(req);
      JSON.parse(body);
    } catch (err) {
      return send(String(err?.message) === 'too large' ? 413 : 400, '{"error":"invalid body"}');
    }
    await writeFile(fileOf(key), body, 'utf8');
    return send(200, JSON.stringify({ ok: true, savedAt: new Date().toISOString(), bytes: body.length }));
  }

  return send(405, '{"error":"method not allowed"}');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Arsip sekolah berjalan di http://0.0.0.0:${PORT} (folder ${DIR})`);
  if (!SECRET) console.warn('PERINGATAN: ARSIP_SECRET belum diisi — semua penulisan akan ditolak (403).');
});
