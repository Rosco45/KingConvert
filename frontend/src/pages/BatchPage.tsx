import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  Loader2,
  Play,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { BatchStatusResponse, FileDetectionResponse } from '../types';

interface BatchItem {
  id: string;
  file: File;
  selected: boolean;
  detecting: boolean;
  detection?: FileDetectionResponse;
  targetFormat: string;
  error?: string;
}

export const BatchPage: React.FC = () => {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<BatchStatusResponse | null>(null);
  const [launching, setLaunching] = useState(false);

  const handleAddFiles = async (files: File[]) => {
    const added: BatchItem[] = files.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      selected: true,
      detecting: true,
      targetFormat: '',
    }));
    setItems((prev) => [...prev, ...added]);

    for (const entry of added) {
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
                  selected: det.is_valid,
                  error: det.is_valid ? undefined : det.integrity_message,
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
                  selected: false,
                  error: err instanceof Error ? err.message : 'Erreur détection',
                }
              : it
          )
        );
      }
    }
  };

  useEffect(() => {
    if (!batchId) return;
    if (batchStatus && batchStatus.status !== 'running') return;

    const timer = setInterval(async () => {
      try {
        const st = await api.getBatchStatus(batchId);
        setBatchStatus(st);
      } catch {
        // ignore transient errors
      }
    }, 600);

    return () => clearInterval(timer);
  }, [batchId, batchStatus]);

  const applyGlobalTarget = (fmt: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.detection?.compatible_targets.includes(fmt)) {
          return { ...it, targetFormat: fmt };
        }
        return it;
      })
    );
  };

  const launchBatch = async () => {
    const validSelected = items.filter(
      (it) => it.selected && it.targetFormat && it.detection?.is_valid
    );
    if (validSelected.length === 0) return;

    setLaunching(true);
    try {
      const res = await api.startBatch(
        validSelected.map((i) => i.file),
        validSelected.map((i) => i.targetFormat)
      );
      setBatchId(res.batch_id);
      const st = await api.getBatchStatus(res.batch_id);
      setBatchStatus(st);
    } finally {
      setLaunching(false);
    }
  };

  const selectedCount = items.filter((i) => i.selected && i.targetFormat).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Conversion par lots
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Convertissez plusieurs documents simultanément. Un échec isolé n&apos;interrompt jamais le lot.
          </p>
        </div>
        {batchStatus?.zip_download_url && (
          <a
            href={batchStatus.zip_download_url}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <FileArchive className="h-4 w-4" />
            Tout télécharger (.ZIP)
          </a>
        )}
      </div>

      <DropZone onFilesSelected={handleAddFiles} compact />

      {items.length > 0 && !batchStatus && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Appliquer à tous (si compatible) :</span>
              {['pdf', 'png', 'jpg', 'txt', 'docx'].map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => applyGlobalTarget(fmt)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-king-500 hover:text-king-700 dark:border-slate-700 dark:text-slate-200"
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              onClick={launchBatch}
              disabled={selectedCount === 0 || launching}
              className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-5 py-2 text-sm font-semibold text-white hover:bg-king-800 disabled:opacity-50"
            >
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Lancer le lot ({selectedCount})
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    disabled={!item.detection?.is_valid}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, selected: e.target.checked } : x
                        )
                      )
                    }
                    className="h-4 w-4 rounded border-slate-300 text-king-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {item.file.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.detecting
                        ? 'Analyse...'
                        : item.error
                        ? item.error
                        : `${item.detection?.detected_format.toUpperCase()} • ${formatBytes(
                            item.file.size
                          )}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {item.detection?.is_valid && (
                    <select
                      value={item.targetFormat}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, targetFormat: e.target.value } : x
                          )
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                    >
                      {item.detection.compatible_targets.map((t) => (
                        <option key={t} value={t}>
                          → {t.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {batchStatus && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Progression du lot : {batchStatus.completed}/{batchStatus.total} terminé(s)
              </h3>
              {batchStatus.failed > 0 && (
                <p className="text-xs text-rose-600">
                  {batchStatus.failed} fichier(s) en échec (n&apos;affecte pas les autres fichiers).
                </p>
              )}
            </div>
            <button
              onClick={() => {
                setBatchId(null);
                setBatchStatus(null);
                setItems([]);
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              Nouveau lot
            </button>
          </div>

          <div className="space-y-3">
            {batchStatus.jobs.map((job) => (
              <div
                key={job.job_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5 dark:border-slate-800"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {job.status === 'completed' ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  ) : job.status === 'failed' ? (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
                  ) : (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-king-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {job.original_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {job.stage_label} {job.error ? `— ${job.error}` : ''}
                    </p>
                    <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full ${
                          job.status === 'failed'
                            ? 'bg-rose-500'
                            : job.status === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-king-600'
                        }`}
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  </div>
                </div>

                {job.status === 'completed' && job.download_url && (
                  <a
                    href={job.download_url}
                    download={job.output_filename || undefined}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-king-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-king-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Télécharger
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
