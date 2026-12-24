"""Asynchronous job and batch conversion manager."""
import threading
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.config import DEFAULT_MAX_CONCURRENT_JOBS, OUTPUT_DIR
from backend.core.converter import run_conversion_pipeline
from backend.database.db import get_settings, init_db
from backend.models.schemas import BatchStatusResponse, JobStatusResponse
from backend.utils.security import register_output_file


class JobManager:
    """Manages async single and batch conversion jobs with bounded concurrency."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: Dict[str, JobStatusResponse] = {}
        self._job_paths: Dict[str, Path] = {}
        self._batches: Dict[str, List[str]] = {}
        self._executor = ThreadPoolExecutor(max_workers=6)
        init_db()
        self._semaphore = threading.Semaphore(
            max(1, int(get_settings().get("max_concurrent_jobs", DEFAULT_MAX_CONCURRENT_JOBS)))
        )

    def refresh_concurrency(self) -> None:
        """Update semaphore capacity when settings change."""
        limit = max(1, int(get_settings().get("max_concurrent_jobs", 3)))
        with self._lock:
            self._semaphore = threading.Semaphore(limit)

    def submit_job(
        self,
        uploaded_path: Path,
        original_name: str,
        target_format: str,
        options: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Enqueue a conversion job and return its job_id."""
        job_id = uuid.uuid4().hex
        now = datetime.now(timezone.utc).isoformat()
        size = uploaded_path.stat().st_size if uploaded_path.exists() else 0

        job_state = JobStatusResponse(
            job_id=job_id,
            status="queued",
            progress=5,
            stage_label="En file d'attente...",
            original_name=original_name,
            source_format="",
            target_format=target_format.lower(),
            original_size=size,
            created_at=now,
        )
        with self._lock:
            self._jobs[job_id] = job_state

        self._executor.submit(
            self._execute_job, job_id, uploaded_path, original_name, target_format, options
        )
        return job_id

    def submit_batch(self, items: List[Dict[str, Any]]) -> str:
        """Enqueue multiple conversion jobs as a single batch."""
        batch_id = uuid.uuid4().hex
        job_ids: List[str] = []
        for item in items:
            jid = self.submit_job(
                uploaded_path=item["uploaded_path"],
                original_name=item["original_name"],
                target_format=item["target_format"],
                options=item.get("options"),
            )
            job_ids.append(jid)

        with self._lock:
            self._batches[batch_id] = job_ids
        return batch_id

    def _execute_job(
        self,
        job_id: str,
        uploaded_path: Path,
        original_name: str,
        target_format: str,
        options: Optional[Dict[str, Any]],
    ) -> None:
        with self._semaphore:
            def on_progress(status: str, pct: int, label: str) -> None:
                with self._lock:
                    cur = self._jobs.get(job_id)
                    if cur:
                        cur.status = status
                        cur.progress = pct
                        cur.stage_label = label

            try:
                res = run_conversion_pipeline(
                    uploaded_path=uploaded_path,
                    original_name=original_name,
                    target_format=target_format,
                    options=options,
                    progress_cb=on_progress,
                )
                with self._lock:
                    cur = self._jobs[job_id]
                    cur.source_format = res.source_format
                    cur.duration_ms = res.duration_ms
                    cur.warnings = res.warnings
                    cur.validation_checks = res.validation_checks
                    cur.render_check = res.render_check
                    if res.success and res.file_id and res.output_path:
                        cur.status = "completed"
                        cur.progress = 100
                        cur.stage_label = "Conversion terminée et vérifiée."
                        cur.output_size = res.output_size
                        cur.output_filename = res.output_filename
                        cur.file_id = res.file_id
                        cur.download_url = f"/api/download/{res.file_id}"
                        self._job_paths[job_id] = res.output_path
                    else:
                        cur.status = "failed"
                        cur.progress = 100
                        cur.stage_label = "Échec de la conversion"
                        cur.error = res.error or "Erreur inconnue."
            finally:
                # Remove temporary uploaded input file after processing
                try:
                    if uploaded_path.exists():
                        uploaded_path.unlink(missing_ok=True)
                except OSError:
                    pass

    def get_job(self, job_id: str) -> Optional[JobStatusResponse]:
        with self._lock:
            job = self._jobs.get(job_id)
            return job.model_copy() if job else None

    def get_batch(self, batch_id: str) -> Optional[BatchStatusResponse]:
        with self._lock:
            job_ids = self._batches.get(batch_id)
            if job_ids is None:
                return None
            jobs = [self._jobs[jid].model_copy() for jid in job_ids if jid in self._jobs]

        completed = sum(1 for j in jobs if j.status == "completed")
        failed = sum(1 for j in jobs if j.status == "failed")
        total = len(jobs)

        if completed + failed < total:
            status = "running"
        elif failed == 0:
            status = "completed"
        elif completed > 0:
            status = "partial_failure"
        else:
            status = "failed"

        zip_url = f"/api/batch/{batch_id}/zip" if completed > 0 else None
        return BatchStatusResponse(
            batch_id=batch_id,
            status=status,
            total=total,
            completed=completed,
            failed=failed,
            jobs=jobs,
            zip_download_url=zip_url,
        )

    def create_batch_zip(self, batch_id: str) -> Optional[Path]:
        """Bundle all completed files of a batch into a single ZIP archive."""
        with self._lock:
            job_ids = self._batches.get(batch_id)
            if not job_ids:
                return None
            paths = [
                self._job_paths[jid]
                for jid in job_ids
                if jid in self._job_paths and self._job_paths[jid].exists()
            ]

        if not paths:
            return None

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        zip_path = OUTPUT_DIR / f"KingConvert_lot_{batch_id[:8]}.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            used_names = set()
            for p in paths:
                arcname = p.name
                if arcname in used_names:
                    arcname = f"{p.stem}_{uuid.uuid4().hex[:4]}{p.suffix}"
                used_names.add(arcname)
                zf.write(p, arcname=arcname)
        register_output_file(zip_path)
        return zip_path


job_manager = JobManager()
