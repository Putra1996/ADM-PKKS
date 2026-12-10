import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { SearchDialog } from './components/SearchDialog';
import { Onboarding } from './components/Onboarding';
import { WelcomeCard } from './components/WelcomeCard';
import { Icon } from './components/ui/Icon';
import { parseHashQuery, useRouter } from './lib/router';
import { readJson, STORAGE_KEYS } from './lib/storage';
import type { AppState } from './lib/types';
import { useDocumentChrome } from './lib/hooks';
import { useStore } from './state/store';
import { isPristine } from './state/seed';
import { Beranda } from './pages/Beranda';
import { archiveFromQuery, identityFromQuery } from './state/identity';
import { pullFromStore, pushToStore, useCloudSync } from './state/useCloudSync';
import { loadCloudConfig, saveCloudConfig } from './lib/cloud';
import { probeBuiltin } from './lib/builtinArchive';
import { getSyncOrigin } from './lib/cloud';

// Route-level code splitting keeps the first load small.
const Arsip = lazy(() => import('./pages/Arsip').then((m) => ({ default: m.Arsip })));
const Lihat = lazy(() => import('./pages/Lihat').then((m) => ({ default: m.Lihat })));
const Drive = lazy(() => import('./pages/Drive').then((m) => ({ default: m.Drive })));
const QrPage = lazy(() => import('./pages/QrPage').then((m) => ({ default: m.QrPage })));
const Pindai = lazy(() => import('./pages/Pindai').then((m) => ({ default: m.Pindai })));
const Pengaturan = lazy(() => import('./pages/Pengaturan').then((m) => ({ default: m.Pengaturan })));
const Bantuan = lazy(() => import('./pages/Bantuan').then((m) => ({ default: m.Bantuan })));
const Tentang = lazy(() => import('./pages/Tentang').then((m) => ({ default: m.Tentang })));

function PageFallback() {
  return (
    <div className="page" aria-busy="true" aria-label="Memuat halaman">
      <div className="stack">
        <div className="skeleton" style={{ height: 30, width: '38%' }} />
        <div className="skeleton" style={{ height: 14, width: '62%' }} />
        <div className="skeleton" style={{ height: 220, borderRadius: 20 }} />
      </div>
    </div>
  );
}


const PAGE_TITLES: Partial<Record<string, string>> = {
  arsip: 'Arsip dokumen',
  lihat: 'Mode baca',
  drive: 'Google Drive',
  qr: 'Kode QR',
  pindai: 'Pindai QR',
  pengaturan: 'Pengaturan',
  bantuan: 'Bantuan',
  tentang: 'Tentang',
  'tidak-ditemukan': 'Halaman tidak ditemukan',
};

export function App() {
  const { state, actions } = useStore();
  const { route, navigate } = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState<Record<string, string>>(() => parseHashQuery());
  // Perangkat biasa adalah mode pengawas (hanya baca). Mode pengelola hanya
  // aktif pada perangkat ini setelah dibuka dengan #/drive?kelola=1.
  const [adminMode, setAdminMode] = useState(() => {
    try {
      return localStorage.getItem('adm-pkks:mode-pengelola') === '1' || parseHashQuery().kelola === '1' || parseHashQuery().atur === '1';
    } catch {
      return parseHashQuery().kelola === '1' || parseHashQuery().atur === '1';
    }
  });
  // Only an explicit request (`?atur=1`, or the Pengaturan button) opens the
  // setup form. Arriving from a QR code must land on the content instead.
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [setupPrompt, setSetupPrompt] = useState(false);

  // Shared archive ("database"): load the school copy on first paint so a
  // supervisor never sees another school's / empty data.
  const cloud = useCloudSync();
  const bootstrapped = useRef(false);
  // Sekali di awal: periksa apakah situs ini punya arsip online bawaan.
  useEffect(() => {
    void probeBuiltin();
  }, []);
  const pulledAt = useRef(0);
  useEffect(() => {
    if (bootstrapped.current) return;
    // A share link may adopt the shared store a moment after the first paint
    // (see below), so wait until a store is actually configured.
    if (!cloud.connected) return;
    bootstrapped.current = true;
    // Local edits that have not been published yet are never overwritten.
    const published = getSyncOrigin();
    const local = readJson<AppState | null>(STORAGE_KEYS.state, null);
    const hasLocalEdits = Boolean(local) && !published;
    // Arsip online bawaan: perangkat yang belum pernah menyimpan apa pun
    // (HP pengawas, mode samaran) langsung memakai arsip sekolah dari server.
    const pristine = !local || (!published && isPristine(local));
    if (hasLocalEdits && !pristine) return;
    void pullFromStore(true).then((remote) => {
      if (remote) {
        pulledAt.current = Date.now();
        actions.replaceState(remote);
      }
    });
  }, [cloud.connected, actions]);

  // Perangkat lain menyusul perubahan tanpa perlu ditekan: arsip dibaca ulang
  // tiap 15 detik saat tab terlihat. Hanya diterapkan bila tidak ada editan
  // lokal yang belum terkirim, dan tidak saat pengguna sedang mengetik di formulir.
  useEffect(() => {
    if (!cloud.connected || !cloud.autoSync) return;
    if (query.atur === '1' || showOnboarding) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const published = getSyncOrigin();
      const local = readJson<AppState | null>(STORAGE_KEYS.state, null);
      if (local && !published && !isPristine(local)) return;
      void pullFromStore(true).then((remote) => {
        if (!remote) return;
        // Jangan timpa layar yang sedang dipakai mengisi data.
        if (document.querySelector('dialog[open], .modal[open], [data-busy="true"]')) return;
        pulledAt.current = Date.now();
        actions.replaceState(remote);
      });
    }, 15_000);
    return () => window.clearInterval(tick);
  }, [cloud.connected, cloud.autoSync, query.atur, showOnboarding, actions]);

  // Publish changes automatically (except right after a pull, which would echo).
  useEffect(() => {
    if (!adminMode || !cloud.connected || !cloud.autoSync) return;
    if (Date.now() - pulledAt.current < 3000) return;
    const timer = window.setTimeout(() => {
      void pushToStore(state);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [state, cloud.connected, cloud.autoSync, adminMode]);

  // Adopt the school identity carried by a share link / QR code, so scanning a
  // printed code never re-asks "atur nama sekolah".
  const linkedIdentity = useMemo(() => identityFromQuery(query), [query]);
  useEffect(() => {
    if (!linkedIdentity.schoolName) return;
    actions.adoptIdentity(linkedIdentity);
  }, [linkedIdentity, actions]);

  // A share link/QR can carry the shared archive address. Without it a brand-new
  // device (e.g. the pengawas' phone) has no idea where the school copy lives and
  // shows an empty/sample archive until someone configures it by hand.
  const archiveHint = useMemo(() => archiveFromQuery(query), [query]);
  const adoptedStore = useRef('');
  useEffect(() => {
    if (!archiveHint) return;
    const stamp = `${archiveHint.provider}:${archiveHint.location}`;
    if (adoptedStore.current === stamp) return;
    const current = cloud.config;
    if (
      current.provider === archiveHint.provider &&
      current.location.trim() === archiveHint.location &&
      (current.key ?? '') === (archiveHint.key ?? '')
    ) {
      adoptedStore.current = stamp;
      return;
    }
    adoptedStore.current = stamp;
    if (archiveHint.provider === 'bawaan') {
      // Situs ini punya arsip online sendiri: jangan paksa konfigurasi apa pun,
      // cukup pastikan tidak ada toko lama yang menghalangi.
      const current2 = loadCloudConfig();
      if (current2.provider !== 'none') return;
      void probeBuiltin(true);
      return;
    }
    saveCloudConfig({
      provider: archiveHint.provider,
      location: archiveHint.location,
      key: archiveHint.key,
      autoSync: true,
      mirror: current.mirror,
    });
    cloud.saveConfig({
      provider: archiveHint.provider,
      location: archiveHint.location,
      key: archiveHint.key,
      autoSync: true,
      mirror: current.mirror,
    });
  }, [archiveHint, cloud]);

  // Opening the setup form is a one-shot request: remember that it was asked
  // for so finishing it (which strips `?atur=1` from the URL) does not reopen it.
  const setupRequested = useRef(false);
  useEffect(() => {
    if (query.atur === '1') {
      setupRequested.current = true;
      setShowOnboarding(true);
      return;
    }
    if (!adminMode) {
      setSetupPrompt(false);
      return;
    }
    if (setupRequested.current) return;
    // Nudge (never block) when there is something a human must decide:
    // the school identity is still a placeholder, or the archive has no shared
    // store yet — without one, every other device only sees the sample archive.
    setSetupPrompt(!state.profile.schoolName?.trim() || !cloud.connected);
  }, [query.atur, state.profile.schoolName, cloud.connected, adminMode]);

  useDocumentChrome({
    theme: state.settings.theme,
    fontScale: state.settings.fontScale,
    reduceMotion: state.settings.reduceMotion,
  });

  // Refresh hash query params whenever the route changes.
  useEffect(() => {
    setQuery(parseHashQuery());
  }, [route]);

  // Tautan khusus ini hanya mengaktifkan menu pengelola di browser yang
  // membukanya. Tautan publik/QR biasa tidak membawa izin tersebut.
  useEffect(() => {
    if (query.kelola === '1' || query.atur === '1') {
      setAdminMode(true);
      try { localStorage.setItem('adm-pkks:mode-pengelola', '1'); } catch { /* private storage may be unavailable */ }
    }
  }, [query.kelola, query.atur]);

  // Paksa halaman lain kembali ke Beranda untuk perangkat pengawas.
  useEffect(() => {
    if (!adminMode && !['beranda', 'arsip', 'lihat'].includes(route.name)) {
      navigate('#/', { replace: true });
    }
  }, [adminMode, route.name, navigate]);

  // Keep the document title in sync with the active page (tabs, bookmarks, share sheets).
  useEffect(() => {
    const school = state.profile.schoolName?.trim();
    const label = PAGE_TITLES[route.name];
    document.title = label
      ? `${label} · ADM PKKS${school ? ` — ${school}` : ''}`
      : `Beranda · ADM PKKS — Arsip Digital Pengelolaan Kinerja Kepala Sekolah${school ? ` — ${school}` : ''}`;
  }, [route.name, state.profile.schoolName]);

  const openDoc = useCallback(
    (id: string) => {
      navigate(`#/lihat/${encodeURIComponent(id)}`);
    },
    [navigate],
  );

  const openArchive = useCallback(
    (q: string) => {
      navigate(`#/arsip?q=${encodeURIComponent(q)}`);
    },
    [navigate],
  );

  const consumeParams = useCallback(() => {
    setQuery({});
    const clean = window.location.hash.split('?')[0];
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${clean}`);
  }, []);

  const page = useMemo(() => {
    // Jangan tampilkan sekilas halaman konfigurasi sebelum guard navigasi berjalan.
    if (!adminMode && !['beranda', 'arsip', 'lihat'].includes(route.name)) {
      return <Beranda navigate={navigate} onOpenDoc={openDoc} adminMode={false} />;
    }
    switch (route.name) {
      case 'beranda':
        return <Beranda navigate={navigate} onOpenDoc={openDoc} adminMode={adminMode} />;
      case 'arsip':
        return (
          <Arsip
            navigate={navigate}
            onOpenDoc={openDoc}
            initialQuery={query.q}
            initialCategory={query.kategori}
            initialEditId={query.edit}
            autoOpenForm={query.tambah === '1'}
            onConsumeParams={consumeParams}
            readOnly={!adminMode}
          />
        );
      case 'lihat':
        return <Lihat docId={route.docId} navigate={navigate} onOpenDoc={openDoc} adminMode={adminMode} />;
      case 'drive':
        return <Drive navigate={navigate} onOpenDoc={openDoc} />;
      case 'qr':
        return <QrPage navigate={navigate} />;
      case 'pindai':
        return <Pindai navigate={navigate} />;
      case 'pengaturan':
        return <Pengaturan navigate={navigate} />;
      case 'bantuan':
        return <Bantuan navigate={navigate} />;
      case 'tentang':
        return <Tentang navigate={navigate} />;
      default:
        return (
          <div className="page">
            <div className="empty" style={{ marginTop: 40 }}>
              <span className="empty-icon">
                <Icon name="alert" size={22} />
              </span>
              <h1 className="h2">Halaman tidak ditemukan</h1>
              <p className="tiny">Alamat “{route.name === 'tidak-ditemukan' ? route.path : ''}” tidak tersedia.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('#/')}>
                <Icon name="home" size={15} /> Ke beranda
              </button>
            </div>
          </div>
        );
    }
  }, [route, navigate, openDoc, query, consumeParams, adminMode]);

  return (
    <div className={`app${route.name === 'lihat' ? ' app-reader' : ''}`}>
      <a className="skip-link" href="#konten-utama">
        Lewati ke konten utama
      </a>
      <Header route={route} navigate={navigate} onOpenSearch={() => setSearchOpen(true)} adminMode={adminMode} />
      <main id="konten-utama" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>{page}</Suspense>
      </main>
      <Footer navigate={navigate} adminMode={adminMode} />

      {setupPrompt && (
        <WelcomeCard
          connected={cloud.connected}
          onDismiss={() => setSetupPrompt(false)}
          onOpenSettings={() => {
            setSetupPrompt(false);
            navigate('#/pengaturan?tab=data');
          }}
          onSync={() => {
            setSetupPrompt(false);
            navigate('#/pengaturan?tab=data');
          }}
          onStart={() => {
            setSetupPrompt(false);
            setShowOnboarding(true);
          }}
        />
      )}

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenDoc={openDoc}
        onOpenArchive={openArchive}
      />

      {showOnboarding && (
        <Onboarding
          onDone={() => {
            setupRequested.current = false;
            setShowOnboarding(false);
            actions.finishOnboarding();
            actions.log({ kind: 'settings', message: 'Menyelesaikan pengaturan awal' });
            // Drop `?atur=1` from state *and* the URL, otherwise the effect below
            // reopens the form as soon as the profile changes.
            setQuery((prev) => {
              const { atur: _atur, ...rest } = prev;
              return rest;
            });
            const clean = window.location.hash.split('?')[0];
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${clean}`);
          }}
        />
      )}
    </div>
  );
}
