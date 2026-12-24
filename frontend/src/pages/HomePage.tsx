import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { HistoryStats, PageId } from '../types';

interface HomePageProps {
  onNavigate: (page: PageId) => void;
  onQuickFiles: (files: File[]) => void;
}

const SUPPORTED_GROUPS = [
  {
    title: 'Word & Texte',
    formats: 'DOCX, DOC, ODT, RTF → PDF, TXT, HTML, ODT',
    icon: FileText,
    color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40 dark:text-blue-400',
  },
  {
    title: 'Excel & Tableurs',
    formats: 'XLSX, XLS, ODS → PDF, CSV, ODS, XLSX',
    icon: FileSpreadsheet,
    color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400',
  },
  {
    title: 'PowerPoint',
    formats: 'PPTX, PPT, ODP → PDF, ODP',
    icon: Presentation,
    color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-400',
  },
  {
    title: 'PDF & Images',
    formats: 'PDF ↔ PNG, JPG, TXT, DOCX • WEBP, TIFF → PDF',
    icon: ImageIcon,
    color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 dark:text-indigo-400',
  },
];

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, onQuickFiles }) => {
  const [stats, setStats] = useState<HistoryStats | null>(null);

  useEffect(() => {
    api.getHistoryStats().then(setStats).catch(() => {});
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Welcome Header */}
      <div className="rounded-2xl bg-gradient-to-br from-king-800 via-king-700 to-king-600 p-6 text-white shadow-md sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
              <ShieldCheck className="h-3.5 w-3.5" />
              Traitement 100% local • Aucun envoi cloud
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              Bienvenue sur KingConvert
            </h2>
            <p className="mt-1 text-sm text-king-100 sm:text-base">
              Tous vos documents. Un seul convertisseur.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => onNavigate('pdf-tools')}
              className="rounded-xl bg-white/15 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-sm transition hover:bg-white/25"
            >
              Outils PDF
            </button>
            <button
              onClick={() => onNavigate('batch')}
              className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-king-800 shadow-sm transition hover:bg-king-50"
            >
              Conversion par lots
            </button>
          </div>
        </div>
      </div>

      {/* Main DropZone */}
      <DropZone
        onFilesSelected={(files) => {
          onQuickFiles(files);
          onNavigate('convert');
        }}
      />

      {/* Local Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Conversions effectuées
            </span>
            <RefreshCw className="h-5 w-5 text-king-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {stats ? stats.total_conversions : '0'}
          </p>
          <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
            {stats ? `${stats.successful_conversions} réussie(s)` : 'Aucune conversion'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Volume traité
            </span>
            <HardDrive className="h-5 w-5 text-king-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {stats ? formatBytes(stats.total_bytes_processed) : '0 o'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Stockage local uniquement
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Outils populaires
            </span>
            <Sparkles className="h-5 w-5 text-king-600" />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {stats && stats.most_used_formats.length > 0 ? (
              stats.most_used_formats.slice(0, 3).map((m, idx) => (
                <span
                  key={idx}
                  className="rounded-lg bg-king-50 px-2.5 py-1 text-xs font-semibold text-king-700 dark:bg-king-950/60 dark:text-king-300"
                >
                  {m.source_format.toUpperCase()} → {m.target_format.toUpperCase()} ({m.count})
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                DOCX → PDF, PDF → PNG, Fusion PDF
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Supported Formats & Quick Tools */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Formats pris en charge
          </h3>
          <div className="mt-4 space-y-3">
            {SUPPORTED_GROUPS.map((g) => (
              <div
                key={g.title}
                className="flex items-center gap-3.5 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${g.color}`}>
                  <g.icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{g.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{g.formats}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Conversions */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Dernières conversions
            </h3>
            <button
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-king-700 hover:underline dark:text-king-400"
            >
              Tout voir <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 space-y-2.5">
            {stats && stats.recent_entries.length > 0 ? (
              stats.recent_entries.slice(0, 5).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-slate-800"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {entry.original_name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {entry.source_format.toUpperCase()} → {entry.target_format.toUpperCase()} •{' '}
                      {formatBytes(entry.original_size)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                      entry.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {entry.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                    {entry.status === 'completed' ? 'Réussi' : 'Échec'}
                  </span>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                <Layers className="mb-2 h-8 w-8 opacity-40" />
                Aucune conversion récente pour le moment.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
