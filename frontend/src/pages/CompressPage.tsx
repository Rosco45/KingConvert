import React, { useState } from 'react';
import { Archive, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { PDFToolResult } from '../types';

export const CompressPage: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [level, setLevel] = useState<'screen' | 'ebook' | 'printer'>('ebook');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PDFToolResult | null>(null);

  const handleCompress = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('level', level);
      const res = await api.runPdfTool('compress', fd);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la compression.');
    } finally {
      setLoading(false);
    }
  };

  const savedPct =
    result && result.original_size > 0
      ? Math.round(((result.original_size - result.size_bytes) / result.original_size) * 100)
      : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Compression PDF</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Optimisation locale via Ghostscript et PyMuPDF pour réduire le poids de vos PDF sans perdre la lisibilité.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <DropZone
          onFilesSelected={(files) => {
            setFile(files[0]);
            setResult(null);
            setError(null);
          }}
          accept=".pdf,application/pdf"
          multiple={false}
          compact
          title={file ? `PDF sélectionné : ${file.name} (${formatBytes(file.size)})` : 'Déposez un fichier PDF à compresser'}
          subtitle="Traitement local sécurisé"
        />

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { id: 'screen', title: 'Maximale', desc: '72 DPI — Idéal pour e-mail' },
            { id: 'ebook', title: 'Équilibrée', desc: '150 DPI — Qualité / poids optimal' },
            { id: 'printer', title: 'Haute qualité', desc: '300 DPI — Impression' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLevel(opt.id as 'screen' | 'ebook' | 'printer')}
              className={`rounded-xl border p-4 text-left transition ${
                level === opt.id
                  ? 'border-king-600 bg-king-50 dark:border-king-500 dark:bg-king-950/50'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-800'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{opt.title}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={handleCompress}
            disabled={!file || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-king-800 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
            Compresser le PDF
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 p-3.5 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {result.filename}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {formatBytes(result.original_size)} → {formatBytes(result.size_bytes)}
                  {savedPct > 0 ? ` (${savedPct}% économisé)` : ' (déjà optimisé)'}
                </p>
              </div>
            </div>
            <a
              href={result.download_url}
              download={result.filename}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Télécharger
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
