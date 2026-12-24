import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileCheck2,
  Loader2,
  Play,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { JobResultCard } from '../components/JobResultCard';
import { api, formatBytes } from '../services/api';
import { FileDetectionResponse, JobStatusResponse } from '../types';

interface QueuedFile {
  id: string;
  file: File;
  detecting: boolean;
  detection?: FileDetectionResponse;
  detectError?: string;
  targetFormat: string;
  dpi: number;
  csvDelimiter: string;
  imagePageSize: string;
  jobId?: string;
  jobStatus?: JobStatusResponse;
}

interface ConvertPageProps {
  initialFiles?: File[];
  onClearInitialFiles?: () => void;
}

export const ConvertPage: React.FC<ConvertPageProps> = ({
  initialFiles,
  onClearInitialFiles,
}) => {
  const [items, setItems] = useState<QueuedFile[]>([]);

  const addFiles = async (files: File[]) => {
    const newEntries: QueuedFile[] = files.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      detecting: true,
      targetFormat: '',
      dpi: 150,
      csvDelimiter: ',',
      imagePageSize: 'auto',
    }));

    setItems((prev) => [...newEntries, ...prev]);

    for (const entry of newEntries) {
      try {
        const det = await api.detectFile(entry.file);
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  detecting: false,
                  detection: det,
                  targetFormat: det.compatible_targets[0] || '',
                }
              : it
          )
        );
      } catch (err) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  detecting: false,
                  detectError: err instanceof Error ? err.message : 'Erreur lors de la détection.',
                }
              : it
          )
        );
      }
    }
  };

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      addFiles(initialFiles);
      onClearInitialFiles?.();
    }
  }, [initialFiles]);

  // Poll active jobs
  useEffect(() => {
    const active = items.filter(
      (it) =>
        it.jobId &&
        (!it.jobStatus || !['completed', 'failed'].includes(it.jobStatus.status))
    );
    if (active.length === 0) return;

    const timer = setInterval(async () => {
      for (const it of active) {
        if (!it.jobId) continue;
        try {
          const status = await api.getJobStatus(it.jobId);
          setItems((prev) =>
            prev.map((x) => (x.id === it.id ? { ...x, jobStatus: status } : x))
          );
        } catch {
          // ignore transient poll error
        }
      }
    }, 600);

    return () => clearInterval(timer);
  }, [items]);

  const startSingle = async (item: QueuedFile) => {
    if (!item.targetFormat || !item.detection?.is_valid) return;
    try {
      const { job_id } = await api.startConversion(item.file, item.targetFormat, {
        dpi: item.dpi,
        csv_delimiter: item.csvDelimiter,
        page_size: item.imagePageSize,
      });
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, jobId: job_id } : x))
      );
    } catch (err) {
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                detectError: err instanceof Error ? err.message : 'Impossible de démarrer la conversion.',
              }
            : x
        )
      );
    }
  };

  const startAll = () => {
    items.forEach((it) => {
      if (it.detection?.is_valid && it.targetFormat && !it.jobId) {
        startSingle(it);
      }
    });
  };

  const removeEntry = (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const readyCount = items.filter(
    (it) => it.detection?.is_valid && it.targetFormat && !it.jobId
  ).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Convertir des documents
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Détection automatique du format réel, vérification d&apos;intégrité et contrôle du rendu.
          </p>
        </div>
        {readyCount > 1 && (
          <button
            onClick={startAll}
            className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-king-800"
          >
            <Play className="h-4 w-4" />
            Tout convertir ({readyCount})
          </button>
        )}
      </div>

      <DropZone onFilesSelected={addFiles} compact />

      <div className="space-y-4">
        {items.map((item) => {
          if (item.jobStatus) {
            return <JobResultCard key={item.id} job={item.jobStatus} />;
          }

          const det = item.detection;
          const warningMsg =
            det && item.targetFormat ? det.warnings[item.targetFormat] : undefined;

          return (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-king-50 text-king-700 dark:bg-king-950/60 dark:text-king-300">
                    {item.detecting ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : det?.is_valid ? (
                      <FileCheck2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <XCircle className="h-5 w-5 text-rose-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white">
                      {item.file.name}
                    </h4>
                    {item.detecting ? (
                      <p className="text-xs text-slate-500">Analyse binaire et contrôle d&apos;intégrité...</p>
                    ) : det ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Format détecté : <strong>{det.format_label}</strong> • Taille :{' '}
                        {formatBytes(det.size_bytes)}
                        {det.page_count !== null ? ` • ${det.page_count} page(s)/feuille(s)` : ''}
                      </p>
                    ) : null}
                  </div>
                </div>

                <button
                  onClick={() => removeEntry(item.id)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                  title="Retirer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {item.detectError && (
                <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  {item.detectError}
                </div>
              )}

              {det && !det.is_valid && (
                <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  {det.integrity_message}
                </div>
              )}

              {det?.extension_mismatch && det.is_valid && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    L&apos;extension du fichier (.{det.extension}) ne correspond pas à son contenu réel (
                    {det.detected_format.toUpperCase()}). KingConvert utilisera le format réel détecté.
                  </span>
                </div>
              )}

              {det?.is_valid && (
                <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Format de destination
                    </label>
                    <select
                      value={item.targetFormat}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, targetFormat: e.target.value } : x
                          )
                        )
                      }
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-king-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {det.compatible_targets.map((t) => (
                        <option key={t} value={t}>
                          {t.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Contextual conversion parameters */}
                  {det.detected_format === 'pdf' &&
                    (item.targetFormat === 'png' || item.targetFormat === 'jpg') && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                          Résolution (DPI)
                        </label>
                        <select
                          value={item.dpi}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, dpi: Number(e.target.value) } : x
                              )
                            )
                          }
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <option value={100}>100 DPI (Léger)</option>
                          <option value={150}>150 DPI (Standard)</option>
                          <option value={300}>300 DPI (Haute qualité)</option>
                        </select>
                      </div>
                    )}

                  {det.detected_format === 'xlsx' && item.targetFormat === 'csv' && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Séparateur CSV
                      </label>
                      <select
                        value={item.csvDelimiter}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, csvDelimiter: e.target.value } : x
                            )
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <option value=",">Virgule (,)</option>
                        <option value=";">Point-virgule (;)</option>
                      </select>
                    </div>
                  )}

                  {['jpg', 'png', 'webp', 'tiff'].includes(det.detected_format) &&
                    item.targetFormat === 'pdf' && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                          Format de page
                        </label>
                        <select
                          value={item.imagePageSize}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, imagePageSize: e.target.value } : x
                              )
                            )
                          }
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <option value="auto">Taille originale</option>
                          <option value="a4">Centré sur A4</option>
                        </select>
                      </div>
                    )}

                  <button
                    onClick={() => startSingle(item)}
                    className="ml-auto inline-flex items-center gap-2 rounded-xl bg-king-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-king-800"
                  >
                    <Play className="h-4 w-4" />
                    Convertir
                  </button>
                </div>
              )}

              {warningMsg && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{warningMsg}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
