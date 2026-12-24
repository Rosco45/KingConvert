import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eraser,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, formatBytes } from '../services/api';
import { HistoryEntry } from '../types';

export const HistoryPage: React.FC = () => {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const data = await api.getHistory({
        search: search || undefined,
        target_format: formatFilter || undefined,
      });
      setEntries(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, [search, formatFilter]);

  const handleDelete = async (id: number) => {
    await api.deleteHistoryEntry(id);
    loadHistory();
  };

  const handleClearAll = async () => {
    await api.clearHistory();
    loadHistory();
  };

  const handleCleanupTemp = async () => {
    const res = await api.cleanupTemp();
    setStatusMsg(res.message);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Historique local
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Journal SQLite local des conversions (aucun contenu de document n&apos;est conservé).
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleCleanupTemp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Eraser className="h-4 w-4" />
            Nettoyer temporaires
          </button>
          {entries.length > 0 && (
            <button
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-4 w-4" />
              Vider l&apos;historique
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-king-50 p-3 text-xs font-medium text-king-800 dark:bg-king-950/50 dark:text-king-200">
          {statusMsg}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom de fichier..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm focus:border-king-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <select
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="">Tous les formats cibles</option>
          <option value="pdf">PDF</option>
          <option value="docx">DOCX</option>
          <option value="png">PNG</option>
          <option value="jpg">JPG</option>
          <option value="txt">TXT</option>
          <option value="csv">CSV</option>
          <option value="compress">Compression PDF</option>
          <option value="merge">Fusion PDF</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/50">
              <tr>
                <th className="px-4 py-3">Fichier</th>
                <th className="px-4 py-3">Conversion</th>
                <th className="px-4 py-3">Tailles</th>
                <th className="px-4 py-3">Durée</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="max-w-[220px] truncate px-4 py-3 font-medium text-slate-900 dark:text-white">
                    {entry.original_name}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-king-700 dark:text-king-300">
                    {entry.source_format.toUpperCase()} → {entry.target_format.toUpperCase()}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatBytes(entry.original_size)} → {formatBytes(entry.output_size)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {entry.duration_ms !== null ? `${(entry.duration_ms / 1000).toFixed(2)} s` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      title={entry.error_message || undefined}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium ${
                        entry.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                      }`}
                    >
                      {entry.status === 'completed' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {entry.status === 'completed' ? 'Réussi' : 'Échec'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(entry.created_at).toLocaleString('fr-FR')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleDelete(entry.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                      title="Supprimer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-500">
                    Aucune entrée trouvée dans l&apos;historique.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
