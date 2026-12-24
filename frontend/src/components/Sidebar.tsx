import React from 'react';
import {
  Archive,
  Crown,
  FileText,
  FolderClock,
  Home,
  Info,
  Layers,
  Moon,
  RefreshCw,
  Settings,
  Smile,
  Sun,
  X,
} from 'lucide-react';
import { PageId } from '../types';

interface SidebarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Accueil', icon: Home },
  { id: 'convert', label: 'Convertir', icon: RefreshCw },
  { id: 'pdf-tools', label: 'Outils PDF', icon: FileText },
  { id: 'compress', label: 'Compression', icon: Archive },
  { id: 'sticker', label: 'Stickers WhatsApp', icon: Smile },
  { id: 'batch', label: 'Conversion par lots', icon: Layers },
  { id: 'history', label: 'Historique', icon: FolderClock },
  { id: 'settings', label: 'Paramètres', icon: Settings },
  { id: 'about', label: 'Informations', icon: Info },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  theme,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}) => {
  const handleNav = (id: PageId) => {
    onNavigate(id);
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-6 dark:bg-slate-900">
      <div>
        {/* Brand */}
        <div className="mb-8 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-king-700 to-king-500 text-white shadow-md shadow-king-600/20">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                KingConvert
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                100% Local &amp; Sécurisé
              </p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Fermer le menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            return (
              <button
                key={id}
                onClick={() => handleNav(id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-king-700 to-king-600 text-white shadow-sm shadow-king-600/20'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Theme Switcher */}
      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          onClick={onToggleTheme}
          className="flex w-full items-center justify-between rounded-xl bg-slate-100 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
            {theme === 'light' ? 'Mode sombre' : 'Mode clair'}
          </span>
          <span className="rounded-md bg-white px-2 py-0.5 text-xs text-slate-500 shadow-sm dark:bg-slate-900 dark:text-slate-400">
            {theme === 'light' ? 'Clair' : 'Sombre'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        {content}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 w-64 border-r border-slate-200 dark:border-slate-800">
            {content}
          </div>
        </div>
      )}
    </>
  );
};
