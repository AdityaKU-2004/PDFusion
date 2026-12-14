use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::phase9::{
    BackendExportJob, ExportJobRequest, ExportQueueProgressEvent, OutputValidationReportExtended,
};

static JOB_SEQ: AtomicU64 = AtomicU64::new(1);

fn now_unix_label() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format!("{secs}")
}

#[derive(Clone, Default)]
pub struct ExportQueueManager {
    jobs: Arc<Mutex<Vec<BackendExportJob>>>,
    cancel_flags: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    validation_reports: Arc<Mutex<HashMap<String, OutputValidationReportExtended>>>,
    progress_snapshots: Arc<Mutex<HashMap<String, ExportQueueProgressEvent>>>,
}

impl ExportQueueManager {
    pub fn create_job(&self, request: ExportJobRequest) -> Result<BackendExportJob, String> {
        let id = request.id.unwrap_or_else(|| {
            let seq = JOB_SEQ.fetch_add(1, Ordering::Relaxed);
            format!("job-{seq}-{}", now_unix_label())
        });

        let job = BackendExportJob {
            id: id.clone(),
            operation: request.operation,
            source_names: request.source_names,
            source_paths: request.source_paths,
            output_file_name: request.output_file_name,
            output_directory: request.output_directory,
            output_path: request.output_path,
            estimated_size_bytes: request.estimated_size_bytes,
            overwrite: request.overwrite,
            status: "pending".to_string(),
            progress_percent: 0,
            stage: "queued".to_string(),
            message: "Queued for local export.".to_string(),
            created_at: now_unix_label(),
            started_at: None,
            completed_at: None,
            error_message: None,
            output_paths: Vec::new(),
            validation_report: None,
            payload: request.payload,
        };

        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut flags) = self.cancel_flags.lock() {
            flags.insert(id, flag);
        }

        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        list.retain(|j| j.id != job.id);
        list.push(job.clone());
        Ok(job)
    }

    pub fn get_queue(&self) -> Result<Vec<BackendExportJob>, String> {
        let list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        Ok(list.clone())
    }

    pub fn get_job(&self, job_id: &str) -> Result<BackendExportJob, String> {
        let list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        list.iter()
            .find(|j| j.id == job_id)
            .cloned()
            .ok_or_else(|| format!("Export job '{job_id}' was not found in queue."))
    }

    pub fn cancel_flag_for_job(&self, job_id: &str) -> Arc<AtomicBool> {
        if let Ok(mut flags) = self.cancel_flags.lock() {
            return Arc::clone(
                flags
                    .entry(job_id.to_string())
                    .or_insert_with(|| Arc::new(AtomicBool::new(false))),
            );
        }
        Arc::new(AtomicBool::new(false))
    }

    pub fn reset_cancel_flag(&self, job_id: &str) -> Arc<AtomicBool> {
        let flag = self.cancel_flag_for_job(job_id);
        flag.store(false, Ordering::SeqCst);
        flag
    }

    pub fn set_job_processing(&self, job_id: &str, message: &str) -> Result<(), String> {
        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let job = list
            .iter_mut()
            .find(|j| j.id == job_id)
            .ok_or_else(|| format!("Export job '{job_id}' not found."))?;
        job.status = "processing".to_string();
        job.started_at = Some(now_unix_label());
        job.progress_percent = 5;
        job.stage = "processing".to_string();
        job.message = message.to_string();
        job.error_message = None;
        Ok(())
    }

    pub fn update_progress(
        &self,
        job_id: &str,
        stage: &str,
        percent: Option<u8>,
        indeterminate: bool,
        message: &str,
    ) {
        let mut current_file_name = String::new();
        let mut operation = String::new();

        if let Ok(mut list) = self.jobs.lock() {
            if let Some(job) = list.iter_mut().find(|j| j.id == job_id) {
                if stage == "verifying" {
                    job.status = "verifying".to_string();
                }
                if let Some(pct) = percent {
                    job.progress_percent = pct.min(100);
                }
                job.stage = stage.to_string();
                job.message = message.to_string();
                current_file_name = job.output_file_name.clone();
                operation = job.operation.clone();
            }
        }

        if let Ok(mut snaps) = self.progress_snapshots.lock() {
            snaps.insert(
                job_id.to_string(),
                ExportQueueProgressEvent {
                    job_id: job_id.to_string(),
                    operation,
                    current_file_name,
                    stage: stage.to_string(),
                    percent,
                    indeterminate,
                    message: message.to_string(),
                },
            );
        }
    }

    pub fn mark_completed(
        &self,
        job_id: &str,
        output_paths: Vec<String>,
        report: OutputValidationReportExtended,
    ) -> Result<BackendExportJob, String> {
        if let Ok(mut reports) = self.validation_reports.lock() {
            reports.insert(report.output_path.clone(), report.clone());
        }

        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let job = list
            .iter_mut()
            .find(|j| j.id == job_id)
            .ok_or_else(|| format!("Export job '{job_id}' not found."))?;
        job.status = "completed".to_string();
        job.progress_percent = 100;
        job.stage = "completed".to_string();
        job.message = format!(
            "Exported and verified {} page{}.",
            report.page_count,
            if report.page_count == 1 { "" } else { "s" }
        );
        job.completed_at = Some(now_unix_label());
        job.output_paths = output_paths;
        job.validation_report = Some(report);
        job.error_message = None;
        Ok(job.clone())
    }

    pub fn mark_failed_or_cancelled(
        &self,
        job_id: &str,
        cancelled: bool,
        message: String,
        validation_report: Option<OutputValidationReportExtended>,
    ) -> Result<BackendExportJob, String> {
        if let Some(ref rep) = validation_report {
            if let Ok(mut reports) = self.validation_reports.lock() {
                reports.insert(rep.output_path.clone(), rep.clone());
            }
        }

        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let job = list
            .iter_mut()
            .find(|j| j.id == job_id)
            .ok_or_else(|| format!("Export job '{job_id}' not found."))?;
        job.status = if cancelled {
            "cancelled".to_string()
        } else {
            "failed".to_string()
        };
        job.stage = job.status.clone();
        job.message = message.clone();
        job.completed_at = Some(now_unix_label());
        job.error_message = if cancelled { None } else { Some(message) };
        job.validation_report = validation_report;
        Ok(job.clone())
    }

    pub fn cancel_job(&self, job_id: &str) -> Result<bool, String> {
        let flag = self.cancel_flag_for_job(job_id);
        flag.store(true, Ordering::SeqCst);

        if let Ok(mut list) = self.jobs.lock() {
            if let Some(job) = list.iter_mut().find(|j| j.id == job_id) {
                if job.status == "pending" {
                    job.status = "cancelled".to_string();
                    job.stage = "cancelled".to_string();
                    job.message = "Export cancelled while waiting in queue.".to_string();
                    job.completed_at = Some(now_unix_label());
                }
            }
        }
        Ok(true)
    }

    pub fn retry_job(&self, job_id: &str) -> Result<BackendExportJob, String> {
        let flag = self.reset_cancel_flag(job_id);
        flag.store(false, Ordering::SeqCst);

        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let job = list
            .iter_mut()
            .find(|j| j.id == job_id)
            .ok_or_else(|| format!("Export job '{job_id}' not found."))?;
        job.status = "pending".to_string();
        job.progress_percent = 0;
        job.stage = "queued".to_string();
        job.message = "Re-queued for retry.".to_string();
        job.error_message = None;
        job.completed_at = None;
        job.validation_report = None;
        Ok(job.clone())
    }

    pub fn remove_job(&self, job_id: &str) -> Result<bool, String> {
        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let before = list.len();
        list.retain(|j| !(j.id == job_id && j.status != "processing" && j.status != "verifying"));
        Ok(list.len() < before)
    }

    pub fn clear_completed(&self) -> Result<usize, String> {
        let mut list = self
            .jobs
            .lock()
            .map_err(|_| "Export queue lock poisoned.".to_string())?;
        let before = list.len();
        list.retain(|j| j.status != "completed" && j.status != "cancelled");
        Ok(before.saturating_sub(list.len()))
    }

    pub fn get_progress(&self, job_id: Option<&str>) -> Option<ExportQueueProgressEvent> {
        let snaps = self.progress_snapshots.lock().ok()?;
        if let Some(id) = job_id {
            snaps.get(id).cloned()
        } else {
            snaps.values().last().cloned()
        }
    }

    pub fn store_validation_report(&self, report: OutputValidationReportExtended) {
        if let Ok(mut map) = self.validation_reports.lock() {
            map.insert(report.output_path.clone(), report);
        }
    }

    pub fn get_validation_report(&self, output_path: &str) -> Option<OutputValidationReportExtended> {
        self.validation_reports
            .lock()
            .ok()
            .and_then(|m| m.get(output_path).cloned())
    }
}
