import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  Scissors,
  Smile,
  Sparkles,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { StickerResult } from '../types';

const MAX_WHATSAPP_DURATION = 10;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs.toFixed(1)}`;
}

export const StickerPage: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(6);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StickerResult | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);

  const isVideo = useMemo(() => {
    if (!file) return false;
    return /\.(mp4|webm|mov|avi|mkv)$/i.test(file.name) || file.type.startsWith('video/');
  }, [file]);

  const isGif = useMemo(() => {
    if (!file) return false;
    return /\.gif$/i.test(file.name) || file.type === 'image/gif';
  }, [file]);

  const previewUrl = useMemo(() => {
    if (!file || !isVideo) return null;
    return URL.createObjectURL(file);
  }, [file, isVideo]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (files: File[]) => {
    const selected = files[0];
    if (!selected) return;
    setFile(selected);
    setResult(null);
    setError(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setVideoDuration(0);
    setStartSec(0);
    setEndSec(6);
  };

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const dur = Math.round(vid.duration * 10) / 10;
    setVideoDuration(dur);
    setStartSec(0);
    setEndSec(Math.min(dur, 6));
    vid.currentTime = 0;
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setCurrentTime(vid.currentTime);
    if (isPlaying && vid.currentTime >= endSec) {
      vid.currentTime = startSec;
    }
  };

  const togglePlaySelection = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
    } else {
      if (vid.currentTime < startSec || vid.currentTime >= endSec) {
        vid.currentTime = startSec;
      }
      vid.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const updateStart = (val: number) => {
    const clampedStart = Math.max(0, Math.min(val, Math.max(0, videoDuration - 0.5)));
    let nextEnd = endSec;
    if (nextEnd <= clampedStart + 0.5) {
      nextEnd = Math.min(videoDuration, clampedStart + 0.5);
    }
    if (nextEnd - clampedStart > MAX_WHATSAPP_DURATION) {
      nextEnd = Math.min(videoDuration, clampedStart + MAX_WHATSAPP_DURATION);
    }
    setStartSec(Math.round(clampedStart * 10) / 10);
    setEndSec(Math.round(nextEnd * 10) / 10);
    if (videoRef.current) {
      videoRef.current.currentTime = clampedStart;
    }
  };

  const updateEnd = (val: number) => {
    const clampedEnd = Math.min(videoDuration, Math.max(0.5, val));
    let nextStart = startSec;
    if (clampedEnd <= nextStart + 0.5) {
      nextStart = Math.max(0, clampedEnd - 0.5);
    }
    if (clampedEnd - nextStart > MAX_WHATSAPP_DURATION) {
      nextStart = Math.max(0, clampedEnd - MAX_WHATSAPP_DURATION);
    }
    setStartSec(Math.round(nextStart * 10) / 10);
    setEndSec(Math.round(clampedEnd * 10) / 10);
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(nextStart, clampedEnd - 0.5);
    }
  };

  const setStartAtPlayhead = () => updateStart(currentTime);
  const setEndAtPlayhead = () => updateEnd(currentTime);

  const selectedDuration = Math.max(0.5, Math.round((endSec - startSec) * 10) / 10);

  const handleGenerate = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    if (videoRef.current && isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    try {
      const dur = isVideo || isGif ? selectedDuration : 6;
      const res = await api.createSticker(file, fitMode, startSec, dur);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création du sticker.');
    } finally {
      setLoading(false);
    }
  };

  const startPct = videoDuration > 0 ? (startSec / videoDuration) * 100 : 0;
  const endPct = videoDuration > 0 ? (endSec / videoDuration) * 100 : 100;
  const playheadPct = videoDuration > 0 ? (currentTime / videoDuration) * 100 : 0;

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
          onFilesSelected={handleFileSelect}
          accept="image/*,video/*,.webp,.tiff,.gif,.mp4,.webm,.mov,.avi,.mkv"
          multiple={false}
          compact
          title={
            file
              ? `Média sélectionné : ${file.name} (${formatBytes(file.size)})`
              : 'Déposez une image, un GIF ou une vidéo'
          }
          subtitle="Sortie automatique : WebP 512×512 px (≤ 100 Ko fixe / ≤ 500 Ko animé)"
        />

        {/* Interactive Video Player & Segment Selector */}
        {isVideo && previewUrl && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Scissors className="h-4 w-4 text-king-600" />
                Sélectionner l&apos;extrait vidéo (max {MAX_WHATSAPP_DURATION} s)
              </div>
              <span className="rounded-lg bg-king-50 px-2.5 py-1 text-xs font-semibold text-king-700 dark:bg-king-950/60 dark:text-king-300">
                Portion : {formatTime(startSec)} → {formatTime(endSec)} ({selectedDuration} s)
              </span>
            </div>

            <div className="overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                src={previewUrl}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setIsPlaying(false)}
                playsInline
                className="mx-auto max-h-72 w-full object-contain"
              />
            </div>

            {videoDuration > 0 && (
              <div className="mt-4 space-y-4">
                {/* Visual Timeline Bar */}
                <div
                  className="relative h-8 cursor-pointer overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const clickedTime = ratio * videoDuration;
                    if (videoRef.current) {
                      videoRef.current.currentTime = clickedTime;
                      setCurrentTime(clickedTime);
                    }
                  }}
                >
                  {/* Selected Segment Highlight */}
                  <div
                    className="absolute inset-y-0 border-x-2 border-king-700 bg-king-500/35"
                    style={{
                      left: `${startPct}%`,
                      width: `${Math.max(1, endPct - startPct)}%`,
                    }}
                  />
                  {/* Current Playhead */}
                  <div
                    className="absolute inset-y-0 w-0.5 bg-rose-500"
                    style={{ left: `${playheadPct}%` }}
                  />
                </div>

                {/* Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlaySelection}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-king-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-king-800"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isPlaying ? 'Pause' : 'Lire la sélection'}
                    </button>
                    <button
                      type="button"
                      onClick={setStartAtPlayhead}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      [ Début ici
                    </button>
                    <button
                      type="button"
                      onClick={setEndAtPlayhead}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Fin ici ]
                    </button>
                  </div>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Curseur : {formatTime(currentTime)} / {formatTime(videoDuration)}
                  </span>
                </div>

                {/* Start & End Sliders */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Début de l&apos;extrait</span>
                      <span>{formatTime(startSec)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, videoDuration - 0.5)}
                      step={0.1}
                      value={startSec}
                      onChange={(e) => updateStart(Number(e.target.value))}
                      className="w-full accent-king-700"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Fin de l&apos;extrait</span>
                      <span>{formatTime(endSec)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={videoDuration}
                      step={0.1}
                      value={endSec}
                      onChange={(e) => updateEnd(Number(e.target.value))}
                      className="w-full accent-king-700"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Fallback duration selector for animated GIFs */}
        {isGif && (
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Début GIF (secondes)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={startSec}
                onChange={(e) => setStartSec(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Durée max (1–10 s)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                step={0.5}
                value={endSec - startSec}
                onChange={(e) =>
                  setEndSec(startSec + Math.min(10, Math.max(1, Number(e.target.value))))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
        )}

        {/* Fit Mode Options */}
        <div className="mt-6">
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Cadrage 512 × 512 px
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                Conserve toute l&apos;image sans couper les bords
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
                Remplit tout le carré 512×512
              </p>
            </button>
          </div>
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
