import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui/Icon';
import { useStore } from '../state/store';
import type { Route } from '../lib/router';
import { routeToHash } from '../lib/router';

interface NavItem {
  label: string;
  hash: string;
  route: Route['name'];
  icon: string;
}

const NAV: NavItem[] = [
  { label: 'Beranda', hash: '#/', route: 'beranda', icon: 'home' },
  { label: 'Arsip', hash: '#/arsip', route: 'arsip', icon: 'archive' },
  { label: 'Drive', hash: '#/drive', route: 'drive', icon: 'drive' },
  { label: 'Kode QR', hash: '#/qr', route: 'qr', icon: 'qr' },
  { label: 'Panduan', hash: '#/bantuan', route: 'bantuan', icon: 'help' },
];

export function Header({
  route,
  navigate,
  onOpenSearch,
  adminMode = false,
}: {
  route: Route;
  navigate: (path: string) => void;
  onOpenSearch: () => void;
  adminMode?: boolean;
}) {
  const { state, actions } = useStore();
  const [themeMenu, setThemeMenu] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setThemeMenu(false);
  }, [route]);

  useEffect(() => {
    if (!themeMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setThemeMenu(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [themeMenu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      if (typing) return;
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenSearch]);

  const cycleTheme = () => {
    const order: Array<typeof state.settings.theme> = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
    actions.updateSettings({ theme: next });
  };

  const themeIcon = state.settings.theme === 'dark' ? 'moon' : state.settings.theme === 'light' ? 'sun' : 'contrast';
  const themeLabel =
    state.settings.theme === 'dark' ? 'Mode gelap' : state.settings.theme === 'light' ? 'Mode terang' : 'Ikuti sistem';

  return (
    <header className="app-header">
      <div className="shell header-inner">
        <a
          className="brand"
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            navigate('#/');
          }}
          aria-label="ADM PKKS — ke beranda"
        >
          <span className="brand-mark" aria-hidden="true">
            <Icon name="book" size={19} strokeWidth={1.9} />
          </span>
          <span className="brand-text">
            <strong>ADM PKKS</strong>
            <small>Arsip Digital Kepala Sekolah</small>
          </span>
        </a>

        <nav className="desktop-nav" aria-label="Navigasi utama">
          {NAV.filter((item) => adminMode || ['beranda', 'arsip'].includes(item.route)).map((item) => {
            const active =
              item.route === route.name ||
              (item.route === 'arsip' && route.name === 'lihat') ||
              (item.route === 'bantuan' && route.name === 'tentang');
            return (
              <a
                key={item.hash}
                href={item.hash}
                className={`nav-link${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.hash);
                }}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="header-actions">
          <button type="button" className="search-trigger" onClick={onOpenSearch} aria-label="Cari dokumen (tekan garis miring)">
            <Icon name="search" size={16} />
            <span>Cari dokumen…</span>
            <kbd>/</kbd>
          </button>

          {adminMode && <button
            type="button"
            className="icon-btn btn-scan"
            onClick={() => navigate('#/pindai')}
            aria-label="Pindai kode QR"
            title="Pindai kode QR"
          >
            <Icon name="scan" size={19} />
          </button>}

          <div className="theme-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Tema: ${themeLabel}. Ubah tema`}
              aria-expanded={themeMenu}
              onClick={() => setThemeMenu((v) => !v)}
            >
              <Icon name={themeIcon} size={18} />
            </button>
            {themeMenu && (
              <div className="theme-menu" role="menu" aria-label="Pilih tema">
                {(
                  [
                    ['system', 'contrast', 'Ikuti sistem'],
                    ['light', 'sun', 'Terang'],
                    ['dark', 'moon', 'Gelap'],
                  ] as const
                ).map(([value, icon, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={state.settings.theme === value}
                    className={state.settings.theme === value ? 'is-active' : ''}
                    onClick={() => {
                      actions.updateSettings({ theme: value });
                      setThemeMenu(false);
                    }}
                  >
                    <Icon name={icon} size={16} />
                    {label}
                    {state.settings.theme === value && <Icon name="check" size={14} />}
                  </button>
                ))}
                <hr className="divider" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    cycleTheme();
                    setThemeMenu(false);
                  }}
                >
                  <Icon name="refresh" size={16} />
                  Ganti cepat
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn btn-menu"
            aria-label="Buka menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            <Icon name={mobileOpen ? 'close' : 'menu'} size={20} />
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="mobile-nav">
          <nav aria-label="Navigasi seluler">
            {NAV.filter((item) => adminMode || ['beranda', 'arsip'].includes(item.route)).map((item) => (
              <a
                key={item.hash}
                href={item.hash}
                className={route.name === item.route ? 'is-active' : ''}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.hash);
                  setMobileOpen(false);
                }}
              >
                <Icon name={item.icon} size={18} />
                {item.label}
              </a>
            ))}
            {adminMode && <><a
              href="#/pindai"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/pindai');
                setMobileOpen(false);
              }}
            >
              <Icon name="scan" size={18} />
              Pindai QR
            </a>
            <a
              href="#/pengaturan"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/pengaturan');
                setMobileOpen(false);
              }}
            >
              <Icon name="settings" size={18} />
              Pengaturan
            </a></>}
          </nav>
        </div>
      )}
    </header>
  );
}

export function footerNav() {
  return NAV.map((n) => ({ ...n, href: routeToHash({ name: n.route } as Route) }));
}
