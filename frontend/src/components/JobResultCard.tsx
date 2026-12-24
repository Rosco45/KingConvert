import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FolderOpen,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { api, formatBytes } from '../services/api';
import { JobStatusResponse } from '../types';

interface JobResultCardProps {
  job: JobStatusResponse;
}

export const JobResultCard: React.FC<JobResultCardProps> = ({ job }) => {
  const [folderMsg, setFolderMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const isRunning = !['completed', 'failed'].includes(job.status);

  const handleOpenFolder = async () => {
    if (!job.file_id) return;
    try {
      const res = await api.openFolder(job.file_id);
      setFolderMsg(res.message);
    } catch (err) {
      setFolderMsg(err instanceof Error ? err.message : 'Ouverture impossible.');
    }
  };

  return (
    <div className="animate-fade-in rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {isRunning && <Loader2 className="h-5 w-5 animate-spin text-king-600" />}
            {job.status === 'completed' && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
            {job.status === 'failed' && <XCircle className="h-5 w-5 text-rose-600" />}
            <h4 className="font-semibold text-slate-900 dark:text-white">{job.original_name}</h4>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {job.source_format ? job.source_format.toUpperCase() : 'Détection'} →{' '}
            {job.target_format.toUpperCase()} • {formatBytes(job.original_size)}
            {job.output_size !== null ? ` → ${formatBytes(job.output_size)}` : ''}
            {job.duration_ms !== null ? ` • ${(job.duration_ms / 1000).toFixed(2)} s` : ''}
          </p>
        </div>

        {job.status === 'completed' && job.download_url && (
          <div className="flex flex-wrap items-center gap-2">
            {job.render_check?.preview_available && job.render_check.preview_url && (
              <button
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Eye className="h-4 w-4" />
                {showPreview ? 'Masquer aperçu' : 'Aperçu'}
              </button>
            )}
            <button
              onClick={handleOpenFolder}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderOpen className="h-4 w-4" />
              Dossier
            </button>
            <a
              href={job.download_url}
              download={job.output_filename || undefined}
              className="inline-flex items-center gap-1.5 rounded-xl bg-king-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-king-800"
            >
              <Download className="h-4 w-4" />
              Télécharger
            </a>
          </div>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600 dark:text-slate-300">{job.stage_label}</span>
          <span className="font-semibold text-slate-700 dark:text-slate-200">{job.progress}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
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

      {job.error && (
        <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {job.error}
        </div>
      )}

      {job.warnings.length > 0 && (
        <div className="mt-3 space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {job.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {job.validation_checks.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {job.validation_checks.map((chk, idx) => (
            <span
              key={idx}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                chk.passed
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
              title={chk.message}
            >
              <ShieldCheck className="h-3 w-3" />
              {chk.step}
            </span>
          ))}
          {job.render_check?.page_dimensions && (
            <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Dimensions : {job.render_check.page_dimensions}
            </span>
          )}
        </div>
      )}

      {job.render_check?.notes && job.render_check.notes.length > 0 && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {job.render_check.notes.join(' ')}
        </p>
      )}

      {folderMsg && (
        <p className="mt-2 text-xs text-king-700 dark:text-king-300">{folderMsg}</p>
      )}

      {showPreview && job.render_check?.preview_url && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950">
          <p className="mb-2 text-xs font-medium text-slate-500">Aperçu de la première page :</p>
          <img
            src={job.render_check.preview_url}
            alt="Aperçu du rendu"
            className="mx-auto max-h-80 rounded-lg border border-slate-200 object-contain shadow-sm dark:border-slate-800"
          />
        </div>
      )}
    </div>
  );
};
