/**
 * Cloudflare Worker — arsip bersama ADM PKKS tanpa Google Cloud.
 *
 * KENAPA BERKAS INI ADA
 * Banyak akun belajar.id tidak boleh membuka Google Cloud Console (wajib 2SV dan
 * kebijakan domain melarangnya), sehingga API key / OAuth Client ID tidak bisa
 * dibuat. Worker ini memberi penyimpanan arsip bersama memakai jalur "Database /
 * API sendiri" yang sudah tersedia di aplikasi: satu endpoint HTTPS + satu KV.
 *
 * CARA PASANG (sekitar 5 menit, gratis)
 * 1. Buka https://dash.cloudflare.com → Workers & Pages → Create → Worker.
 * 2. Beri nama, misalnya `arsip-sdn-klumprit-04`, lalu Deploy.
 * 3. Edit kode → tempel SELURUH isi berkas ini → Deploy.
 * 4. Worker → Settings → Variables and Secrets:
 *    - Storage → KV namespace → Bind → Variable name: `ARSIP`, pilih/buat namespace.
 *    - Secret `SECRET` = kunci rahasia panjang (mis. hasil `openssl rand -hex 24`).
 *      Opsional: `NAMA_SEKOLAH` = nama sekolah untuk judul halaman.
 * 5. Salin URL Worker, mis. `https://arsip-sdn-klumprit-04.USER.workers.dev`.
 * 6. Di aplikasi: Pengaturan → Data & cadangan → Penyimpanan bersama →
 *    Penyedia `Database / API sendiri`, Alamat `https://…workers.dev`,
 *    Kunci akses `SECRET`, lalu Simpan dan tekan Simpan ke penyimpanan bersama.
 * 7. Buka URL Worker tanpa parameter untuk melihat panel arsip (jumlah dokumen,
 *    waktu simpan terakhir, dan tombol unduh cadangan).
 *
 * CATATAN KEAMANAN
 * - Hanya pemegang SECRET yang bisa menulis (PUT). Membaca tidak perlu kunci agar
 *   pengawas bisa membuka arsip dengan tautan sekolah — ubah `BACA_PUBLIK = false`
 *   di bawah bila arsip harus tertutup (aplikasi lalu perlu kunci untuk membaca).
 * - Berkas unggahan (PDF/foto) TIDAK ikut: yang disimpan hanya data arsip JSON,
 *   sama seperti opsi Google Drive/database lain di aplikasi.
 */

/** Set `false` bila arsip tidak boleh dibaca tanpa kunci. */
const BACA_PUBLIK = true;

const MAX_BYTES = 4_000_000;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Archive-Key',
  'Access-Control-Max-Age': '86400',
};

const json = (body, status = 200, extra = {}) =>
  new Response(body, {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });

const keyOf = (url) => (url.searchParams.get('kelas') || 'default').replace(/[^a-z0-9-]/gi, '').slice(0, 64) || 'default';

/** Ringkasan isi arsip; tidak pernah melempar galat. */
function summarize(raw) {
  try {
    const data = JSON.parse(raw);
    const state = data?.state ?? data;
    const docs = Array.isArray(state?.docs) ? state.docs : [];
    const teachers = Array.isArray(state?.teachers) ? state.teachers : [];
    return {
      ok: true,
      sekolah: state?.profile?.schoolName || '—',
      npsn: state?.profile?.npsn || '—',
      kepsek: state?.profile?.kepalaSekolah || '—',
      dokumen: docs.length,
      guru: teachers.length,
      disimpan: data?.savedAt || null,
      versi: data?.version ?? null,
      aplikasi: data?.app || null,
    };
  } catch {
    return { ok: false };
  }
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function halaman(judul, isi) {
  return `<!doctype html>
<html lang="id"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(judul)}</title>
<style>
  :root{color-scheme:light dark}
  body{margin:0;padding:28px 18px 48px;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
       background:#f6f8f7;color:#10201d}
  main{max-width:820px;margin:0 auto}
  h1{font-size:24px;margin:0 0 4px}
  p.sub{margin:0 0 24px;color:#5b6b67;font-size:14px}
  .card{background:#fff;border:1px solid #dfe9e6;border-radius:14px;padding:18px 20px;margin-bottom:14px}
  .card h2{font-size:15px;margin:0 0 10px;color:#0f766e;letter-spacing:.02em;text-transform:uppercase}
  dl{display:grid;grid-template-columns:150px 1fr;gap:6px 14px;margin:0;font-size:14.5px}
  dt{color:#5b6b67}dd{margin:0;font-weight:600}
  a.btn,button{display:inline-block;margin-top:14px;padding:9px 16px;border-radius:10px;border:1px solid #0f766e;
       background:#0f766e;color:#fff;font:inherit;font-size:14px;text-decoration:none;cursor:pointer}
  a.plain{background:#fff;color:#0f766e;margin-left:8px}
  code{background:#eef4f2;border-radius:6px;padding:1px 6px;font-size:13px}
  ul{margin:0;padding-left:20px}li{margin:4px 0}
  footer{margin-top:22px;color:#7b8a86;font-size:12.5px}
  @media (prefers-color-scheme:dark){
    body{background:#0d1513;color:#e8f1ef}.card{background:#132220;border-color:#243a36}
    p.sub,dt,footer{color:#96a9a4}code{background:#1d302c}a.plain{background:#132220}
  }
</style></head><body><main>${isi}<footer>ADM PKKS · panel arsip sekolah · data JSON di Cloudflare KV</footer></main></body></html>`;
}

function panelArsip(req, env, keys) {
  const nama = env.NAMA_SEKOLAH || 'Arsip sekolah';
  const daftar = keys.length
    ? `<ul>${keys
        .map(
          (k) =>
            `<li><code>${esc(k.name)}</code> · ${(k.metadata?.bytes ?? k.size ?? 0).toLocaleString('id-ID')} bita · ` +
            `diperbarui ${esc(k.metadata?.savedAt || k.metadata?.updated || '—')} · ` +
            `<a href="?kelas=${encodeURIComponent(k.name)}&unduh=1">unduh</a> · ` +
            `<a href="?kelas=${encodeURIComponent(k.name)}&ringkas=1">ringkasan</a></li>`,
        )
        .join('')}</ul>`
    : '<p>Belum ada arsip tersimpan. Buka aplikasi lalu tekan <strong>Simpan ke penyimpanan bersama</strong>.</p>';

  return new Response(
    halaman(
      nama,
      `<h1>${esc(nama)}</h1>
      <p class="sub">Panel baca-saja untuk pengawas. Arsip ditulis dari aplikasi ADM PKKS.</p>
      <div class="card"><h2>Arsip tersimpan</h2>${daftar}</div>
      <div class="card"><h2>Cara pakai</h2>
        <p>Alamat penyimpanan untuk aplikasi:<br><code>${esc(new URL(req.url).origin)}</code></p>
        <p>Salin alamat di atas ke <strong>Pengaturan → Data &amp; cadangan → Penyimpanan bersama</strong>,
        pilih <strong>Database / API sendiri</strong>, lalu isi kunci akses sesuai rahasia Worker.</p>
      </div>`,
    ),
    { headers: { ...CORS, 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (req.method === 'GET' && !url.searchParams.get('kelas') && !url.searchParams.get('ringkas')) {
      try {
        const list = await env.ARSIP.list();
        return panelArsip(req, env, list.keys);
      } catch {
        return new Response(
          halaman('Arsip sekolah', '<h1>Arsip sekolah</h1><p class="sub">KV binding <code>ARSIP</code> belum dipasang.</p>'),
          { headers: { ...CORS, 'Content-Type': 'text/html; charset=utf-8' } },
        );
      }
    }

    const key = keyOf(url);

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (!BACA_PUBLIK && !(env.SECRET && req.headers.get('X-Archive-Key') === env.SECRET)) {
        return json('{"error":"forbidden"}', 403);
      }
      const body = await env.ARSIP.get(key);
      if (!body) return json('{}', 404);

      if (url.searchParams.get('ringkas')) return json(JSON.stringify(summarize(body)), 200);
      if (url.searchParams.get('unduh')) {
        return new Response(body, {
          status: 200,
          headers: {
            ...CORS,
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="arsip-${key}.json"`,
          },
        });
      }
      return json(body);
    }

    if (req.method === 'PUT') {
      if (!env.SECRET || req.headers.get('X-Archive-Key') !== env.SECRET) {
        return json('{"error":"forbidden"}', 403);
      }
      const body = await req.text();
      if (body.length > MAX_BYTES) return json('{"error":"too large"}', 413);
      try {
        JSON.parse(body);
      } catch {
        return json('{"error":"invalid json"}', 400);
      }
      const info = summarize(body);
      const savedAt = info.disimpan || new Date().toISOString();
      await env.ARSIP.put(key, body, { metadata: { bytes: body.length, savedAt, sekolah: info.sekolah } });
      return json(JSON.stringify({ ok: true, savedAt, bytes: body.length }), 200);
    }

    return json('{"error":"method not allowed"}', 405);
  },
};
