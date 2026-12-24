import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Smile,
  Sparkles,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { StickerResult } from '../types';

export const StickerPage: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(6);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StickerResult | null>(null);

  const isVideoOrGif = file
    ? /\.(mp4|webm|mov|avi|mkv|gif)$/i.test(file.name) || file.type.startsWith('video/')
    : false;

  const handleGenerate = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.createSticker(file, fitMode, startSec, durationSec);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création du sticker.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
          Stickers WhatsApp
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Convertissez vos images (PNG, JPG, WEBP, TIFF) ou vidéos/GIF (MP4, WEBM, MOV, GIF) en
          stickers WebP 512×512 conformes aux limites WhatsApp.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <DropZone
          onFilesSelected={(files) => {
            setFile(files[0]);
            setResult(null);
            setError(null);
          }}
          accept="image/*,video/*,.webp,.tiff,.gif,.mp4,.webm,.mov,.avi,.mkv"
          multiple={false}
          compact
          title={
            file
              ? `Média sélectionné : ${file.name} (${formatBytes(file.size)})`
              : 'Déposez une image, un GIF ou une courte vidéo'
          }
          subtitle="Sortie automatique : WebP 512×512 px (≤ 100 Ko fixe / ≤ 500 Ko animé)"
        />

        {/* Options */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Cadrage 512 × 512 px
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFitMode('contain')}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  fitMode === 'contain'
                    ? 'border-king-600 bg-king-50 font-semibold text-king-800 dark:border-king-500 dark:bg-king-950/50 dark:text-king-200'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <p>Adapter (fond transparent)</p>
                <p className="mt-0.5 text-[11px] font-normal opacity-75">
                  Conserve toute l&apos;image
                </p>
              </button>
              <button
                type="button"
                onClick={() => setFitMode('cover')}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  fitMode === 'cover'
                    ? 'border-king-600 bg-king-50 font-semibold text-king-800 dark:border-king-500 dark:bg-king-950/50 dark:text-king-200'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <p>Recadrer au carré</p>
                <p className="mt-0.5 text-[11px] font-normal opacity-75">
                  Remplit tout le 512×512
                </p>
              </button>
            </div>
          </div>

          {isVideoOrGif && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Début (secondes)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={startSec}
                  onChange={(e) => setStartSec(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Durée max (1–10 s)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={durationSec}
                  onChange={(e) =>
                    setDurationSec(Math.min(10, Math.max(1, Number(e.target.value))))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={handleGenerate}
            disabled={!file || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-king-800 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smile className="h-4 w-4" />}
            Créer le sticker WhatsApp
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 p-3.5 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-6 flex flex-col items-center gap-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:flex-row dark:border-slate-800 dark:bg-slate-950/50">
            {/* Transparency checkerboard preview */}
            <div
              className="flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 shadow-sm dark:border-slate-700"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              }}
            >
              <img
                src={result.preview_url}
                alt="Aperçu du sticker WhatsApp"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <span className="inline-flex items-center gap-1 rounded-lg bg-king-50 px-2.5 py-1 text-xs font-semibold text-king-700 dark:bg-king-950/60 dark:text-king-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  {result.animated ? 'Sticker animé' : 'Sticker fixe'} • {result.width}×{result.height} px
                </span>
                {result.within_whatsapp_limit ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Conforme WhatsApp ({formatBytes(result.size_bytes)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Poids élevé ({formatBytes(result.size_bytes)}) — essayez une durée plus courte
                  </span>
                )}
              </div>

              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {result.filename}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Original : {formatBytes(result.original_size)} → Sticker WebP :{' '}
                {formatBytes(result.size_bytes)} • {(result.duration_ms / 1000).toFixed(2)} s
              </p>

              <div className="pt-2">
                <a
                  href={result.download_url}
                  download={result.filename}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  Télécharger le sticker (.webp)
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
