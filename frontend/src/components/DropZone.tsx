import React, { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

interface DropZoneProps {
  onFilesSelected: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export const DropZone: React.FC<DropZoneProps> = ({
  onFilesSelected,
  multiple = true,
  accept,
  title = 'Glissez-déposez vos documents ici',
  subtitle = 'Word, Excel, PowerPoint, PDF ou Images — Traitement 100% local',
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFilesSelected(multiple ? files : [files[0]]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
    e.target.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={`group cursor-pointer rounded-2xl border-2 border-dashed transition-all ${
        compact ? 'p-6' : 'p-10'
      } ${
        dragging
          ? 'border-king-600 bg-king-50/70 dark:border-king-400 dark:bg-king-950/30'
          : 'border-slate-300 bg-white hover:border-king-500 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-king-500 dark:hover:bg-slate-800/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        onChange={handleChange}
        className="hidden"
      />
      <div className="flex flex-col items-center text-center">
        <div
          className={`mb-4 flex items-center justify-center rounded-2xl transition-transform group-hover:scale-105 ${
            compact ? 'h-12 w-12' : 'h-16 w-16'
          } bg-gradient-to-br from-king-100 to-king-50 text-king-700 dark:from-king-900/50 dark:to-king-950/50 dark:text-king-300`}
        >
          <UploadCloud className={compact ? 'h-6 w-6' : 'h-8 w-8'} />
        </div>
        <p className="text-base font-semibold text-slate-900 dark:text-white">{title}</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-king-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-king-800"
        >
          Sélectionner des fichiers
        </button>
      </div>
    </div>
  );
};
