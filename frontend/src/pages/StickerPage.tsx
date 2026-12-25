import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Smile,
  Sparkles,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { StickerResult } from '../types';

const MAX_WHATSAPP_DURATION = 10;
const MIN_SEGMENT_DURATION = 0.5;

type DragMode = 'start' | 'end' | 'move' | null;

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
  const timelineRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    originX: number;
    origStart: number;
    origEnd: number;
  }>({ mode: null, originX: 0, origStart: 0, origEnd: 0 });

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

  const seekVideo = (time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
    setCurrentTime(time);
  };

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const dur = Math.round(vid.duration * 10) / 10;
    setVideoDuration(dur);
    setStartSec(0);
    setEndSec(Math.min(dur, 5));
    seekVideo(0);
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

  const applyRange = (nextStart: number, nextEnd: number, scrubTo?: number) => {
    const s = Math.round(Math.max(0, nextStart) * 10) / 10;
    const e = Math.round(Math.min(videoDuration, nextEnd) * 10) / 10;
    setStartSec(s);
    setEndSec(e);
    if (scrubTo !== undefined) {
      seekVideo(scrubTo);
    }
  };

  const handlePresetDuration = (dur: number) => {
    if (videoDuration <= 0) return;
    const targetDur = Math.min(dur, videoDuration, MAX_WHATSAPP_DURATION);
    let nextStart = startSec;
    let nextEnd = nextStart + targetDur;
    if (nextEnd > videoDuration) {
      nextEnd = videoDuration;
      nextStart = Math.max(0, videoDuration - targetDur);
    }
    applyRange(nextStart, nextEnd, nextStart);
  };

  // Pointer-based dragging on timeline handles & window
  const beginDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (videoRef.current && isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    dragStateRef.current = {
      mode,
      originX: e.clientX,
      origStart: startSec,
      origEnd: endSec,
    };
  };

  const onTimelinePointerMove = (e: React.PointerEvent) => {
    const { mode, originX, origStart, origEnd } = dragStateRef.current;
    if (!mode || !timelineRef.current || videoDuration <= 0) return;

    const width = timelineRef.current.getBoundingClientRect().width;
    if (width <= 0) return;
    const deltaSec = ((e.clientX - originX) / width) * videoDuration;

    if (mode === 'start') {
      let s = Math.max(0, Math.min(origStart + deltaSec, origEnd - MIN_SEGMENT_DURATION));
      let end = origEnd;
      if (end - s > MAX_WHATSAPP_DURATION) {
        end = s + MAX_WHATSAPP_DURATION;
      }
      applyRange(s, end, s);
    } else if (mode === 'end') {
      let end = Math.min(videoDuration, Math.max(origEnd + deltaSec, origStart + MIN_SEGMENT_DURATION));
      let s = origStart;
      if (end - s > MAX_WHATSAPP_DURATION) {
        s = end - MAX_WHATSAPP_DURATION;
      }
      applyRange(s, end, end);
    } else if (mode === 'move') {
      const span = origEnd - origStart;
      let s = origStart + deltaSec;
      if (s < 0) s = 0;
      if (s + span > videoDuration) s = Math.max(0, videoDuration - span);
      applyRange(s, s + span, s);
    }
  };

  const endDrag = () => {
    dragStateRef.current.mode = null;
  };

  const handleTimelineTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current || videoDuration <= 0) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekVideo(ratio * videoDuration);
  };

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
          Transformez vos images, GIF ou vidéos en stickers WebP 512×512 prêts pour WhatsApp.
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
              ? `Média prêt : ${file.name} (${formatBytes(file.size)})`
              : 'Déposez une image, un GIF ou une vidéo'
          }
          subtitle="Format WhatsApp automatique : WebP 512×512 px (≤ 100 Ko fixe / ≤ 500 Ko animé)"
        />

        {/* Interactive Video Player & Intuitive Drag Trimmer */}
        {isVideo && previewUrl && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scissors className="h-4 w-4 text-king-600" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Glissez les poignées pour choisir votre extrait
                </span>
              </div>
              <span className="rounded-full bg-king-100 px-3 py-1 text-xs font-semibold text-king-800 dark:bg-king-950/70 dark:text-king-200">
                {formatTime(startSec)} – {formatTime(endSec)} • {selectedDuration} s (max {MAX_WHATSAPP_DURATION} s)
              </span>
            </div>

            {/* Video Viewport */}
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                src={previewUrl}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setIsPlaying(false)}
                onClick={togglePlaySelection}
                playsInline
                className="mx-auto max-h-80 w-full cursor-pointer object-contain"
              />
              {!isPlaying && videoDuration > 0 && (
                <button
                  type="button"
                  onClick={togglePlaySelection}
                  className="absolute inset-0 flex items-center justify-center bg-black/20 transition hover:bg-black/30"
                  aria-label="Lire l'extrait"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-king-700 shadow-lg backdrop-blur-sm">
                    <Play className="ml-0.5 h-6 w-6" />
                  </span>
                </button>
              )}
            </div>

            {videoDuration > 0 && (
              <div className="mt-5 space-y-4">
                {/* Timeline with Draggable Handles & Movable Selection Window */}
                <div
                  ref={timelineRef}
                  onPointerMove={onTimelinePointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onClick={handleTimelineTrackClick}
                  className="relative h-12 select-none touch-none overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800"
                >
                  {/* Dimmed excluded areas */}
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 bg-slate-900/45"
                    style={{ width: `${startPct}%` }}
                  />
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 bg-slate-900/45"
                    style={{ width: `${Math.max(0, 100 - endPct)}%` }}
                  />

                  {/* Movable Selected Window */}
                  <div
                    onPointerDown={(e) => beginDrag('move', e)}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-y-0 cursor-grab border-y-2 border-king-600 bg-king-500/20 active:cursor-grabbing"
                    style={{
                      left: `${startPct}%`,
                      width: `${Math.max(2, endPct - startPct)}%`,
                    }}
                    title="Glisser pour déplacer la portion"
                  >
                    {/* Left Handle */}
                    <div
                      onPointerDown={(e) => beginDrag('start', e)}
                      className="absolute inset-y-0 -left-2 flex w-4 cursor-ew-resize items-center justify-center rounded-l-md bg-king-700 text-white shadow"
                      title="Ajuster le début"
                    >
                      <span className="h-5 w-0.5 rounded-full bg-white/90" />
                    </div>

                    {/* Right Handle */}
                    <div
                      onPointerDown={(e) => beginDrag('end', e)}
                      className="absolute inset-y-0 -right-2 flex w-4 cursor-ew-resize items-center justify-center rounded-r-md bg-king-700 text-white shadow"
                      title="Ajuster la fin"
                    >
                      <span className="h-5 w-0.5 rounded-full bg-white/90" />
                    </div>
                  </div>

                  {/* Playhead Line */}
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-rose-500 shadow"
                    style={{ left: `${playheadPct}%` }}
                  />
                </div>

                {/* Transport + Quick Presets */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlaySelection}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-king-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-king-800"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isPlaying ? 'Pause' : 'Lire la sélection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRange(currentTime, Math.min(videoDuration, currentTime + selectedDuration), currentTime)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Démarrer ici
                    </button>
                  </div>

                  {/* Quick duration pills */}
                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">Durée :</span>
                    {[3, 5, 8, 10]
                      .filter((d) => d <= Math.ceil(videoDuration))
                      .map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handlePresetDuration(d)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            Math.abs(selectedDuration - d) < 0.2
                              ? 'bg-king-700 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:border-king-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {d}s
                        </button>
                      ))}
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
          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Cadrage du sticker (512 × 512 px)
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setFitMode('contain')}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                fitMode === 'contain'
                  ? 'border-king-600 bg-king-50 text-king-900 dark:border-king-500 dark:bg-king-950/50 dark:text-king-100'
                  : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-king-700 shadow-sm dark:bg-slate-800 dark:text-king-300">
                <Minimize2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold">Adapter (fond transparent)</p>
                <p className="text-[11px] opacity-75">Image entière, bords transparents</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFitMode('cover')}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                fitMode === 'cover'
                  ? 'border-king-600 bg-king-50 text-king-900 dark:border-king-500 dark:bg-king-950/50 dark:text-king-100'
                  : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-king-700 shadow-sm dark:bg-slate-800 dark:text-king-300">
                <Maximize2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold">Recadrer au carré</p>
                <p className="text-[11px] opacity-75">Remplit tout le carré 512×512</p>
              </div>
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
