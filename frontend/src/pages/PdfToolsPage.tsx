import React, { useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Droplets,
  FileOutput,
  FileText,
  Hash,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { api, formatBytes } from '../services/api';
import { PDFInspectResponse, PDFToolResult } from '../types';

type ToolId =
  | 'merge'
  | 'split'
  | 'extract'
  | 'delete'
  | 'reorder'
  | 'rotate'
  | 'pagenumbers'
  | 'watermark'
  | 'compress'
  | 'extract-text'
  | 'to-images';

const TOOLS: {
  id: ToolId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'merge', label: 'Fusionner', desc: 'Combiner plusieurs PDF', icon: Layers },
  { id: 'split', label: 'Diviser', desc: 'Séparer en plusieurs PDF', icon: Scissors },
  { id: 'extract', label: 'Extraire pages', desc: 'Garder certaines pages', icon: FileOutput },
  { id: 'delete', label: 'Supprimer pages', desc: 'Retirer des pages', icon: Trash2 },
  { id: 'reorder', label: 'Réorganiser', desc: 'Changer l’ordre des pages', icon: ArrowUp },
  { id: 'rotate', label: 'Pivoter', desc: 'Rotation 90° / 180° / 270°', icon: RotateCw },
  { id: 'pagenumbers', label: 'Numéroter', desc: 'Ajouter numéros de page', icon: Hash },
  { id: 'watermark', label: 'Filigrane', desc: 'Texte en transparence', icon: Droplets },
  { id: 'compress', label: 'Compresser', desc: 'Réduire la taille', icon: Archive },
  { id: 'extract-text', label: 'Extraire texte', desc: 'Exporter en TXT', icon: FileText },
  { id: 'to-images', label: 'PDF → Images', desc: 'PNG ou JPG haute qualité', icon: ImageIcon },
];

interface MergeItem {
  file: File;
  inspect?: PDFInspectResponse;
  selectedPages: number[];
}

export const PdfToolsPage: React.FC = () => {
  const [activeTool, setActiveTool] = useState<ToolId>('merge');
  const [loading, setLoading] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PDFToolResult | null>(null);

  // Merge state
  const [mergeItems, setMergeItems] = useState<MergeItem[]>([]);

  // Single PDF state
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [inspectData, setInspectData] = useState<PDFInspectResponse | null>(null);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [pageOrder, setPageOrder] = useState<number[]>([]);

  // Tool params
  const [splitMode, setSplitMode] = useState<'single' | 'every_n' | 'ranges'>('ranges');
  const [splitRanges, setSplitRanges] = useState('1-2');
  const [splitEveryN, setSplitEveryN] = useState(1);
  const [pagesInput, setPagesInput] = useState('');
  const [rotateAngle, setRotateAngle] = useState(90);
  const [numPosition, setNumPosition] = useState('bottom-center');
  const [numFormat, setNumFormat] = useState('Page {n} / {total}');
  const [wmText, setWmText] = useState('CONFIDENTIEL');
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [compressLevel, setCompressLevel] = useState('ebook');
  const [imgFmt, setImgFmt] = useState('png');
  const [imgDpi, setImgDpi] = useState(150);

  const resetOutput = () => {
    setError(null);
    setResult(null);
  };

  const handleSelectTool = (id: ToolId) => {
    setActiveTool(id);
    resetOutput();
  };

  const handleMergeFiles = async (files: File[]) => {
    resetOutput();
    setInspecting(true);
    try {
      const added: MergeItem[] = [];
      for (const f of files) {
        const info = await api.inspectPdf(f);
        added.push({
          file: f,
          inspect: info,
          selectedPages: info.pages.map((p) => p.page_number),
        });
      }
      setMergeItems((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’inspection du PDF.');
    } finally {
      setInspecting(false);
    }
  };

  const handleSingleFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    resetOutput();
    setSingleFile(f);
    setInspecting(true);
    try {
      const info = await api.inspectPdf(f);
      setInspectData(info);
      const allPages = info.pages.map((p) => p.page_number);
      setSelectedPages([]);
      setPageOrder(allPages);
      setPagesInput(info.page_count > 1 ? `1-${Math.min(2, info.page_count)}` : '1');
    } catch (err) {
      setInspectData(null);
      setError(err instanceof Error ? err.message : 'PDF invalide ou protégé.');
    } finally {
      setInspecting(false);
    }
  };

  const toggleMergePage = (itemIdx: number, pageNum: number) => {
    setMergeItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        const exists = it.selectedPages.includes(pageNum);
        const next = exists
          ? it.selectedPages.filter((p) => p !== pageNum)
          : [...it.selectedPages, pageNum].sort((a, b) => a - b);
        return { ...it, selectedPages: next };
      })
    );
  };

  const toggleSinglePage = (pageNum: number) => {
    setSelectedPages((prev) => {
      const next = prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b);
      setPagesInput(next.join(','));
      return next;
    });
  };

  const moveOrderPage = (idx: number, dir: -1 | 1) => {
    setPageOrder((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const executeTool = async () => {
    resetOutput();
    setLoading(true);
    try {
      const fd = new FormData();
      let endpoint: string = activeTool;

      if (activeTool === 'merge') {
        if (mergeItems.length < 2) {
          throw new Error('Ajoutez au moins 2 fichiers PDF pour la fusion.');
        }
        const selections: string[] = [];
        mergeItems.forEach((it) => {
          fd.append('files', it.file);
          selections.push(
            it.selectedPages.length > 0 ? it.selectedPages.join(',') : 'all'
          );
        });
        fd.append('page_selections', JSON.stringify(selections));
      } else {
        if (!singleFile) throw new Error('Veuillez sélectionner un fichier PDF.');
        fd.append('file', singleFile);

        if (activeTool === 'split') {
          fd.append('mode', splitMode);
          if (splitMode === 'ranges') fd.append('ranges', splitRanges);
          if (splitMode === 'every_n') fd.append('every_n', String(splitEveryN));
        } else if (activeTool === 'extract' || activeTool === 'delete') {
          const val = pagesInput.trim() || selectedPages.join(',');
          if (!val) throw new Error('Sélectionnez au moins une page.');
          fd.append('pages', val);
        } else if (activeTool === 'reorder') {
          fd.append('order', JSON.stringify(pageOrder));
        } else if (activeTool === 'rotate') {
          fd.append('angle', String(rotateAngle));
          if (selectedPages.length > 0) fd.append('pages', selectedPages.join(','));
        } else if (activeTool === 'pagenumbers') {
          fd.append('position', numPosition);
          fd.append('format_str', numFormat);
        } else if (activeTool === 'watermark') {
          fd.append('text', wmText);
          fd.append('opacity', String(wmOpacity));
        } else if (activeTool === 'compress') {
          fd.append('level', compressLevel);
        } else if (activeTool === 'to-images') {
          fd.append('fmt', imgFmt);
          fd.append('dpi', String(imgDpi));
        }
      }

      const res = await api.runPdfTool(endpoint, fd);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du traitement PDF.');
    } finally {
      setLoading(false);
    }
  };

  const usesVisualPages = ['split', 'extract', 'delete', 'rotate'].includes(activeTool);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Outils PDF</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Boîte à outils complète avec sélection visuelle des pages, traitement 100% local via PyMuPDF et Ghostscript.
        </p>
      </div>

      {/* Tool Selector Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {TOOLS.map(({ id, label, desc, icon: Icon }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              onClick={() => handleSelectTool(id)}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-king-600 bg-king-50 text-king-800 shadow-sm dark:border-king-500 dark:bg-king-950/60 dark:text-king-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-king-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-king-700 dark:text-king-400' : 'text-slate-400'}`} />
              <span className="mt-2 text-xs font-semibold">{label}</span>
              <span className="text-[11px] opacity-75">{desc}</span>
            </button>
          );
        })}
      </div>

      {/* Workspace Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {activeTool === 'merge' ? (
          <div className="space-y-4">
            <DropZone
              onFilesSelected={handleMergeFiles}
              accept=".pdf,application/pdf"
              multiple
              compact
              title="Ajoutez 2 ou plusieurs fichiers PDF à fusionner"
              subtitle="Vous pourrez choisir les pages à inclure pour chaque document"
            />
            {inspecting && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Analyse des pages du PDF...
              </div>
            )}
            {mergeItems.map((item, idx) => (
              <div
                key={`${item.file.name}-${idx}`}
                className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {idx + 1}. {item.file.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.inspect?.page_count} page(s) • {item.selectedPages.length} sélectionnée(s)
                    </p>
                  </div>
                  <button
                    onClick={() => setMergeItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {item.inspect && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.inspect.pages.slice(0, 24).map((p) => {
                      const checked = item.selectedPages.includes(p.page_number);
                      return (
                        <button
                          key={p.page_number}
                          type="button"
                          onClick={() => toggleMergePage(idx, p.page_number)}
                          className={`group relative overflow-hidden rounded-lg border p-1 transition ${
                            checked
                              ? 'border-king-600 ring-2 ring-king-500/30'
                              : 'border-slate-200 opacity-50 dark:border-slate-700'
                          }`}
                        >
                          <img
                            src={`/api/pdf/thumbnail/${item.inspect!.file_id}/${p.page_number}`}
                            alt={`Page ${p.page_number}`}
                            className="h-20 w-14 rounded object-cover"
                          />
                          <span className="mt-1 block text-center text-[10px] font-semibold">
                            p.{p.page_number}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            <DropZone
              onFilesSelected={handleSingleFile}
              accept=".pdf,application/pdf"
              multiple={false}
              compact
              title={singleFile ? `Fichier chargé : ${singleFile.name}` : 'Déposez votre document PDF'}
              subtitle={
                inspectData
                  ? `${inspectData.page_count} page(s) • ${formatBytes(inspectData.size_bytes)}`
                  : 'Validation et aperçu des pages automatiques'
              }
            />

            {inspecting && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Génération des miniatures...
              </div>
            )}

            {/* Visual Page Selection for Split / Extract / Delete / Rotate */}
            {inspectData && usesVisualPages && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Sélection visuelle des pages (cliquez pour sélectionner) :
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {inspectData.pages.slice(0, 30).map((p) => {
                    const active = selectedPages.includes(p.page_number);
                    return (
                      <button
                        key={p.page_number}
                        type="button"
                        onClick={() => toggleSinglePage(p.page_number)}
                        className={`rounded-xl border p-1.5 transition ${
                          active
                            ? 'border-king-600 bg-king-50 ring-2 ring-king-500/30 dark:bg-king-950/50'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <img
                          src={`/api/pdf/thumbnail/${inspectData.file_id}/${p.page_number}`}
                          alt={`Page ${p.page_number}`}
                          className="h-24 w-16 rounded object-cover"
                        />
                        <span className="mt-1 block text-center text-xs font-semibold">
                          Page {p.page_number}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reorder visual UI */}
            {inspectData && activeTool === 'reorder' && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Nouvel ordre des pages :
                </p>
                <div className="flex flex-wrap gap-3">
                  {pageOrder.map((pageNum, idx) => (
                    <div
                      key={`${pageNum}-${idx}`}
                      className="flex flex-col items-center rounded-xl border border-slate-200 p-2 dark:border-slate-700"
                    >
                      <img
                        src={`/api/pdf/thumbnail/${inspectData.file_id}/${pageNum}`}
                        alt={`Page ${pageNum}`}
                        className="h-24 w-16 rounded object-cover"
                      />
                      <span className="mt-1 text-xs font-semibold">Page {pageNum}</span>
                      <div className="mt-1 flex gap-1">
                        <button
                          type="button"
                          onClick={() => moveOrderPage(idx, -1)}
                          disabled={idx === 0}
                          className="rounded bg-slate-100 p-1 text-slate-600 disabled:opacity-30 dark:bg-slate-800 dark:text-slate-300"
                          title="Monter"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOrderPage(idx, 1)}
                          disabled={idx === pageOrder.length - 1}
                          className="rounded bg-slate-100 p-1 text-slate-600 disabled:opacity-30 dark:bg-slate-800 dark:text-slate-300"
                          title="Descendre"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tool-specific parameters */}
            {activeTool === 'split' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Mode de division
                  </label>
                  <select
                    value={splitMode}
                    onChange={(e) => setSplitMode(e.target.value as 'single' | 'every_n' | 'ranges')}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="ranges">Par plages (ex: 1-3, 4-6)</option>
                    <option value="every_n">Toutes les N pages</option>
                    <option value="single">1 page par fichier PDF</option>
                  </select>
                </div>
                {splitMode === 'ranges' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Plages de pages
                    </label>
                    <input
                      type="text"
                      value={splitRanges}
                      onChange={(e) => setSplitRanges(e.target.value)}
                      placeholder="ex: 1-2, 3-5"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
                {splitMode === 'every_n' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Pages par fichier
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={splitEveryN}
                      onChange={(e) => setSplitEveryN(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )}
              </div>
            )}

            {(activeTool === 'extract' || activeTool === 'delete') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Pages concernées (ex: 1, 3-5)
                </label>
                <input
                  type="text"
                  value={pagesInput}
                  onChange={(e) => setPagesInput(e.target.value)}
                  placeholder="ex: 1-3, 5"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            )}

            {activeTool === 'rotate' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Angle de rotation (laisser aucune page sélectionnée = tout le document)
                </label>
                <select
                  value={rotateAngle}
                  onChange={(e) => setRotateAngle(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={90}>90° horaire</option>
                  <option value={180}>180°</option>
                  <option value={270}>270° (90° anti-horaire)</option>
                </select>
              </div>
            )}

            {activeTool === 'pagenumbers' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Position
                  </label>
                  <select
                    value={numPosition}
                    onChange={(e) => setNumPosition(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="bottom-center">Bas - Centre</option>
                    <option value="bottom-right">Bas - Droite</option>
                    <option value="bottom-left">Bas - Gauche</option>
                    <option value="top-center">Haut - Centre</option>
                    <option value="top-right">Haut - Droite</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Format ({'{n}'} = page, {'{total}'} = total)
                  </label>
                  <input
                    type="text"
                    value={numFormat}
                    onChange={(e) => setNumFormat(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}

            {activeTool === 'watermark' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Texte du filigrane
                  </label>
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Opacité ({Math.round(wmOpacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.08}
                    max={0.6}
                    step={0.02}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>
            )}

            {activeTool === 'compress' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Niveau de compression
                </label>
                <select
                  value={compressLevel}
                  onChange={(e) => setCompressLevel(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="screen">Compression maximale (72 DPI)</option>
                  <option value="ebook">Équilibrée (150 DPI - Recommandé)</option>
                  <option value="printer">Haute qualité (300 DPI)</option>
                </select>
              </div>
            )}

            {activeTool === 'to-images' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Format image
                  </label>
                  <select
                    value={imgFmt}
                    onChange={(e) => setImgFmt(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="png">PNG</option>
                    <option value="jpg">JPG</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Résolution (DPI)
                  </label>
                  <select
                    value={imgDpi}
                    onChange={(e) => setImgDpi(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={100}>100 DPI</option>
                    <option value={150}>150 DPI</option>
                    <option value={300}>300 DPI</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            onClick={executeTool}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-king-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-king-800 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Exécuter l&apos;opération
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
                  {formatBytes(result.original_size)} → {formatBytes(result.size_bytes)} •{' '}
                  {(result.duration_ms / 1000).toFixed(2)} s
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
