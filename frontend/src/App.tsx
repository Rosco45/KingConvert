import React, { useEffect, useState } from 'react';
import { Crown, Menu } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { AboutPage } from './pages/AboutPage';
import { BatchPage } from './pages/BatchPage';
import { CompressPage } from './pages/CompressPage';
import { ConvertPage } from './pages/ConvertPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { PdfToolsPage } from './pages/PdfToolsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StickerPage } from './pages/StickerPage';
import { api } from './services/api';
import { PageId } from './types';

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<PageId>('home');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickFiles, setQuickFiles] = useState<File[]>([]);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        if (s.theme === 'dark' || s.theme === 'light') {
          setTheme(s.theme);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        theme={theme}
        onToggleTheme={toggleTheme}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-king-700 text-white">
              <Crown className="h-4 w-4" />
            </div>
            <span className="font-bold text-slate-900 dark:text-white">KingConvert</span>
          </div>
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {activePage === 'home' && (
            <HomePage onNavigate={setActivePage} onQuickFiles={setQuickFiles} />
          )}
          {activePage === 'convert' && (
            <ConvertPage
              initialFiles={quickFiles}
              onClearInitialFiles={() => setQuickFiles([])}
            />
          )}
          {activePage === 'pdf-tools' && <PdfToolsPage />}
          {activePage === 'compress' && <CompressPage />}
          {activePage === 'sticker' && <StickerPage />}
          {activePage === 'batch' && <BatchPage />}
          {activePage === 'history' && <HistoryPage />}
          {activePage === 'settings' && (
            <SettingsPage theme={theme} onThemeChange={setTheme} />
          )}
          {activePage === 'about' && <AboutPage />}
        </main>
      </div>
    </div>
  );
};

export default App;
