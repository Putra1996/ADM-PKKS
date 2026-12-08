import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { SearchDialog } from './components/SearchDialog';
import { Onboarding } from './components/Onboarding';
import { Icon } from './components/ui/Icon';
import { useRouter } from './lib/router';
import { useDocumentChrome } from './lib/hooks';
import { useStore } from './state/store';
import { Beranda } from './pages/Beranda';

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

/** Read `?kategori=`, `?tambah=1`, `?edit=` style hints from the hash query. */
function parseHashQuery(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const raw = window.location.hash;
  const qi = raw.indexOf('?');
  if (qi === -1) return {};
  const params = new URLSearchParams(raw.slice(qi + 1));
  const out: Record<string, string> = {};
  params.forEach((v, k) => {
    out[k] = v;
  });
  return out;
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
  const [showOnboarding, setShowOnboarding] = useState(!state.onboarded);

  useDocumentChrome({
    theme: state.settings.theme,
    fontScale: state.settings.fontScale,
    reduceMotion: state.settings.reduceMotion,
  });

  // Refresh hash query params whenever the route changes.
  useEffect(() => {
    setQuery(parseHashQuery());
  }, [route]);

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
    switch (route.name) {
      case 'beranda':
        return <Beranda navigate={navigate} onOpenDoc={openDoc} />;
      case 'arsip':
        return (
          <Arsip
            navigate={navigate}
            onOpenDoc={openDoc}
            initialQuery={query.q}
            initialCategory={query.kategori}
            autoOpenForm={query.tambah === '1'}
            onConsumeParams={consumeParams}
          />
        );
      case 'lihat':
        return <Lihat docId={route.docId} navigate={navigate} onOpenDoc={openDoc} />;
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
  }, [route, navigate, openDoc, query, consumeParams]);

  return (
    <div className={`app${route.name === 'lihat' ? ' app-reader' : ''}`}>
      <a className="skip-link" href="#konten-utama">
        Lewati ke konten utama
      </a>
      <Header route={route} navigate={navigate} onOpenSearch={() => setSearchOpen(true)} />
      <main id="konten-utama" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>{page}</Suspense>
      </main>
      <Footer navigate={navigate} />

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenDoc={openDoc}
        onOpenArchive={openArchive}
      />

      {showOnboarding && (
        <Onboarding
          onDone={() => {
            setShowOnboarding(false);
            actions.log({ kind: 'settings', message: 'Menyelesaikan pengaturan awal' });
          }}
        />
      )}
    </div>
  );
}
