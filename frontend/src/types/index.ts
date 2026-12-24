export type PageId =
  | 'home'
  | 'convert'
  | 'pdf-tools'
  | 'compress'
  | 'sticker'
  | 'batch'
  | 'history'
  | 'settings'
  | 'about';

export interface FileDetectionResponse {
  original_name: string;
  sanitized_name: string;
  extension: string;
  detected_format: string;
  format_label: string;
  category: string;
  size_bytes: number;
  is_valid: boolean;
  integrity_message: string;
  page_count: number | null;
  compatible_targets: string[];
  warnings: Record<string, string>;
  extension_mismatch: boolean;
}

export interface ValidationDetail {
  step: string;
  passed: boolean;
  message: string;
}

export interface RenderCheckReport {
  checked: boolean;
  preview_available: boolean;
  preview_url: string | null;
  source_pages: number | null;
  output_pages: number | null;
  page_dimensions: string | null;
  notes: string[];
}

export interface JobStatusResponse {
  job_id: string;
  status: string;
  progress: number;
  stage_label: string;
  original_name: string;
  source_format: string;
  target_format: string;
  original_size: number;
  output_size: number | null;
  output_filename: string | null;
  file_id: string | null;
  download_url: string | null;
  duration_ms: number | null;
  warnings: string[];
  validation_checks: ValidationDetail[];
  render_check: RenderCheckReport | null;
  error: string | null;
  created_at: string;
}

export interface BatchStatusResponse {
  batch_id: string;
  status: string;
  total: number;
  completed: number;
  failed: number;
  jobs: JobStatusResponse[];
  zip_download_url: string | null;
}

export interface HistoryEntry {
  id: number;
  original_name: string;
  source_format: string;
  target_format: string;
  created_at: string;
  original_size: number;
  output_size: number | null;
  status: string;
  duration_ms: number | null;
  error_message: string | null;
}

export interface HistoryStats {
  total_conversions: number;
  successful_conversions: number;
  failed_conversions: number;
  total_bytes_processed: number;
  most_used_formats: { source_format: string; target_format: string; count: number }[];
  recent_entries: HistoryEntry[];
}

export interface SettingsModel {
  theme: 'light' | 'dark';
  default_output_dir: string;
  max_file_size_mb: number;
  max_concurrent_jobs: number;
  temp_retention_hours: number;
}

export interface EngineVersionInfo {
  name: string;
  installed: boolean;
  version: string | null;
  path: string | null;
  status: string;
}

export interface SystemInfoResponse {
  app_name: string;
  app_version: string;
  host: string;
  port: number;
  temp_size_bytes: number;
  output_size_bytes: number;
  temp_files_count: number;
  output_files_count: number;
  engines: EngineVersionInfo[];
}

export interface PDFInspectPage {
  page_number: number;
  width_pt: number;
  height_pt: number;
  rotation: number;
}

export interface PDFInspectResponse {
  file_id: string;
  filename: string;
  size_bytes: number;
  page_count: number;
  is_encrypted: boolean;
  pages: PDFInspectPage[];
}

export interface PDFToolResult {
  file_id: string;
  filename: string;
  size_bytes: number;
  original_size: number;
  page_count: number | null;
  duration_ms: number;
  download_url: string;
}

export interface StickerResult {
  file_id: string;
  filename: string;
  size_bytes: number;
  original_size: number;
  duration_ms: number;
  download_url: string;
  preview_url: string;
  animated: boolean;
  width: number;
  height: number;
  within_whatsapp_limit: boolean;
  limit_bytes: number;
}
