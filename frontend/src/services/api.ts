import {
  BatchStatusResponse,
  FileDetectionResponse,
  HistoryEntry,
  HistoryStats,
  JobStatusResponse,
  PDFInspectResponse,
  PDFToolResult,
  SettingsModel,
  StickerResult,
  SystemInfoResponse,
} from '../types';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Erreur HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data.detail) message = data.detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes === 0) return '0 o';
  const k = 1024;
  const sizes = ['o', 'Ko', 'Mo', 'Go'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export const api = {
  async detectFile(file: File): Promise<FileDetectionResponse> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/detect', { method: 'POST', body: fd });
    return handleResponse(res);
  },

  async startConversion(
    file: File,
    targetFormat: string,
    options: Record<string, unknown> = {}
  ): Promise<{ job_id: string }> {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('target_format', targetFormat);
    fd.append('options', JSON.stringify(options));
    const res = await fetch('/api/convert', { method: 'POST', body: fd });
    return handleResponse(res);
  },

  async getJobStatus(jobId: string): Promise<JobStatusResponse> {
    const res = await fetch(`/api/jobs/${jobId}`);
    return handleResponse(res);
  },

  async startBatch(
    files: File[],
    targets: string[],
    options: Record<string, unknown> = {}
  ): Promise<{ batch_id: string }> {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('targets', JSON.stringify(targets));
    fd.append('options', JSON.stringify(options));
    const res = await fetch('/api/batch', { method: 'POST', body: fd });
    return handleResponse(res);
  },

  async getBatchStatus(batchId: string): Promise<BatchStatusResponse> {
    const res = await fetch(`/api/batch/${batchId}`);
    return handleResponse(res);
  },

  async openFolder(fileId: string): Promise<{ opened: boolean; path: string; message: string }> {
    const res = await fetch(`/api/open-folder/${fileId}`, { method: 'POST' });
    return handleResponse(res);
  },

  // PDF Tools
  async inspectPdf(file: File): Promise<PDFInspectResponse> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/pdf/inspect', { method: 'POST', body: fd });
    return handleResponse(res);
  },

  async runPdfTool(endpoint: string, formData: FormData): Promise<PDFToolResult> {
    const res = await fetch(`/api/pdf/${endpoint}`, { method: 'POST', body: formData });
    return handleResponse(res);
  },

  // History
  async getHistory(params?: {
    search?: string;
    source_format?: string;
    target_format?: string;
  }): Promise<HistoryEntry[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.source_format) qs.set('source_format', params.source_format);
    if (params?.target_format) qs.set('target_format', params.target_format);
    const res = await fetch(`/api/history?${qs.toString()}`);
    return handleResponse(res);
  },

  async getHistoryStats(): Promise<HistoryStats> {
    const res = await fetch('/api/history/stats');
    return handleResponse(res);
  },

  async deleteHistoryEntry(id: number): Promise<void> {
    const res = await fetch(`/api/history/${id}`, { method: 'DELETE' });
    await handleResponse(res);
  },

  async clearHistory(): Promise<void> {
    const res = await fetch('/api/history', { method: 'DELETE' });
    await handleResponse(res);
  },

  // Settings & System
  async getSettings(): Promise<SettingsModel> {
    const res = await fetch('/api/settings');
    return handleResponse(res);
  },

  async updateSettings(settings: SettingsModel): Promise<SettingsModel> {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    return handleResponse(res);
  },

  async getSystemInfo(): Promise<SystemInfoResponse> {
    const res = await fetch('/api/system/info');
    return handleResponse(res);
  },

  async cleanupTemp(): Promise<{ removed_items: number; message: string }> {
    const res = await fetch('/api/system/cleanup-temp', { method: 'POST' });
    return handleResponse(res);
  },

  async createSticker(
    file: File,
    fitMode: 'contain' | 'cover',
    startSec: number,
    durationSec: number
  ): Promise<StickerResult> {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('fit_mode', fitMode);
    fd.append('start_sec', String(startSec));
    fd.append('duration_sec', String(durationSec));
    const res = await fetch('/api/sticker/create', { method: 'POST', body: fd });
    return handleResponse(res);
  },
};
