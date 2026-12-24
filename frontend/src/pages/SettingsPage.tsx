import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Eraser, Save, XCircle } from 'lucide-react';
import { api, formatBytes } from '../services/api';
import { SettingsModel, SystemInfoResponse } from '../types';

interface SettingsPageProps {
  theme: 'light' | 'dark';
  onThemeChange: (t: 'light' | 'dark') => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ theme, onThemeChange }) => {
  const [settings, setSettings] = useState<SettingsModel | null>(null);
  const [sysInfo, setSysInfo] = useState<SystemInfoResponse | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadData = async () => {
    const [s, info] = await Promise.all([api.getSettings(), api.getSystemInfo()]);
    setSettings(s);
    setSysInfo(info);
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const updated = await api.updateSettings({ ...settings, theme });
    setSettings(updated);
    setSavedMsg('Paramètres enregistrés localement.');
    setTimeout(() => setSavedMsg(null), 3000);
  };

  const handleCleanup = async () => {
    const res = await api.cleanupTemp();
    setSavedMsg(res.message);
    loadData().catch(() => {});
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Paramètres</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configuration locale, gestion du stockage temporaire et état des moteurs de conversion.
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-xl bg-emerald-50 p-3.5 text-sm font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          {savedMsg}
        </div>
      )}

      {settings && (
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Thème de l&apos;interface
              </label>
              <select
                value={theme}
                onChange={(e) => onThemeChange(e.target.value as 'light' | 'dark')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="light">Clair (recommandé)</option>
                <option value="dark">Sombre</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Dossier de sortie local
              </label>
              <input
                type="text"
                value={settings.default_output_dir}
                onChange={(e) =>
                  setSettings({ ...settings, default_output_dir: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Taille maximale autorisée (Mo)
              </label>
              <input
                type="number"
                min={1}
                max={2048}
                value={settings.max_file_size_mb}
                onChange={(e) =>
                  setSettings({ ...settings, max_file_size_mb: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Conversions simultanées max
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.max_concurrent_jobs}
                onChange={(e) =>
                  setSettings({ ...settings, max_concurrent_jobs: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Rétention des fichiers temporaires (heures)
              </label>
              <input
                type="number"
                min={1}
                max={720}
                value={settings.temp_retention_hours}
                onChange={(e) =>
                  setSettings({ ...settings, temp_retention_hours: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={handleCleanup}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Eraser className="h-4 w-4" />
              Nettoyer le stockage temporaire ({sysInfo ? formatBytes(sysInfo.temp_size_bytes) : '...'})
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-king-800"
            >
              <Save className="h-4 w-4" />
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {/* Engines Info */}
      {sysInfo && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <Cpu className="h-5 w-5 text-king-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Moteurs de conversion installés
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sysInfo.engines.map((eng) => (
              <div key={eng.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{eng.name}</p>
                  <p className="text-xs text-slate-500">{eng.version || eng.path || '—'}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    eng.installed
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                  }`}
                >
                  {eng.installed ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  {eng.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
