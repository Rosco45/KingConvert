"""Pydantic schemas for KingConvert API."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class FileDetectionResponse(BaseModel):
    original_name: str
    sanitized_name: str
    extension: str
    detected_format: str
    format_label: str
    category: str
    size_bytes: int
    is_valid: bool
    integrity_message: str
    page_count: Optional[int] = None
    compatible_targets: List[str] = Field(default_factory=list)
    warnings: Dict[str, str] = Field(default_factory=dict)
    extension_mismatch: bool = False


class ValidationDetail(BaseModel):
    step: str
    passed: bool
    message: str


class RenderCheckReport(BaseModel):
    checked: bool = False
    preview_available: bool = False
    preview_url: Optional[str] = None
    source_pages: Optional[int] = None
    output_pages: Optional[int] = None
    page_dimensions: Optional[str] = None
    notes: List[str] = Field(default_factory=list)


class JobStatusResponse(BaseModel):
    job_id: str
    status: str  # queued, validating, preparing, converting, verifying, completed, failed
    progress: int  # 0..100
    stage_label: str
    original_name: str
    source_format: str
    target_format: str
    original_size: int
    output_size: Optional[int] = None
    output_filename: Optional[str] = None
    file_id: Optional[str] = None
    download_url: Optional[str] = None
    duration_ms: Optional[int] = None
    warnings: List[str] = Field(default_factory=list)
    validation_checks: List[ValidationDetail] = Field(default_factory=list)
    render_check: Optional[RenderCheckReport] = None
    error: Optional[str] = None
    created_at: str


class BatchStatusResponse(BaseModel):
    batch_id: str
    status: str  # running, completed, partial_failure, failed
    total: int
    completed: int
    failed: int
    jobs: List[JobStatusResponse]
    zip_download_url: Optional[str] = None


class HistoryEntry(BaseModel):
    id: int
    original_name: str
    source_format: str
    target_format: str
    created_at: str
    original_size: int
    output_size: Optional[int] = None
    status: str
    duration_ms: Optional[int] = None
    error_message: Optional[str] = None


class HistoryStats(BaseModel):
    total_conversions: int
    successful_conversions: int
    failed_conversions: int
    total_bytes_processed: int
    most_used_formats: List[Dict[str, Any]]
    recent_entries: List[HistoryEntry]


class SettingsModel(BaseModel):
    theme: str = "light"  # light | dark
    default_output_dir: str
    max_file_size_mb: int = Field(ge=1, le=2048, default=100)
    max_concurrent_jobs: int = Field(ge=1, le=10, default=3)
    temp_retention_hours: int = Field(ge=1, le=720, default=24)


class EngineVersionInfo(BaseModel):
    name: str
    installed: bool
    version: Optional[str] = None
    path: Optional[str] = None
    status: str


class SystemInfoResponse(BaseModel):
    app_name: str
    app_version: str
    host: str
    port: int
    temp_size_bytes: int
    output_size_bytes: int
    temp_files_count: int
    output_files_count: int
    engines: List[EngineVersionInfo]


class PDFInspectResponse(BaseModel):
    file_id: str
    filename: str
    size_bytes: int
    page_count: int
    is_encrypted: bool
    pages: List[Dict[str, Any]]
