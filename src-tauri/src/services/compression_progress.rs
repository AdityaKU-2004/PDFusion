use std::sync::{Arc, Mutex};
use std::time::Instant;

use crate::models::compression::{CompressionProgressEvent, CompressionProgressSnapshot};

#[derive(Debug, Clone, Copy)]
pub enum CompressionStage {
    ValidatingSource,
    CheckingGhostscript,
    PreparingSettings,
    RunningGhostscript,
    ValidatingOutput,
    CalculatingSize,
    FinalizingOutput,
}

impl CompressionStage {
    pub fn key(&self) -> &'static str {
        match self {
            Self::ValidatingSource => "validating-source",
            Self::CheckingGhostscript => "checking-ghostscript",
            Self::PreparingSettings => "preparing-settings",
            Self::RunningGhostscript => "running-ghostscript",
            Self::ValidatingOutput => "validating-output",
            Self::CalculatingSize => "calculating-size",
            Self::FinalizingOutput => "finalizing-output",
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::ValidatingSource => "Validating source PDF",
            Self::CheckingGhostscript => "Checking Ghostscript",
            Self::PreparingSettings => "Preparing compression settings",
            Self::RunningGhostscript => "Running Ghostscript",
            Self::ValidatingOutput => "Validating compressed PDF",
            Self::CalculatingSize => "Calculating output size",
            Self::FinalizingOutput => "Finalizing output",
        }
    }
}

#[derive(Clone, Default)]
pub struct CompressionProgressTracker {
    pub snapshot: Arc<Mutex<CompressionProgressSnapshot>>,
}

impl Default for CompressionProgressSnapshot {
    fn default() -> Self {
        Self {
            active: false,
            current_job_id: None,
            current_file_name: None,
            stage: None,
            stage_label: None,
            completed_docs: 0,
            total_docs: 0,
            elapsed_ms: 0,
        }
    }
}

impl CompressionProgressTracker {
    pub fn record(&self, event: &CompressionProgressEvent) {
        if let Ok(mut guard) = self.snapshot.lock() {
            guard.active = true;
            guard.current_job_id = Some(event.job_id.clone());
            guard.current_file_name = Some(event.file_name.clone());
            guard.stage = Some(event.stage.clone());
            guard.stage_label = Some(event.stage_label.clone());
            guard.completed_docs = event.completed_docs;
            guard.total_docs = event.total_docs;
            guard.elapsed_ms = event.elapsed_ms;
        }
    }

    pub fn finish(&self) {
        if let Ok(mut guard) = self.snapshot.lock() {
            guard.active = false;
        }
    }

    pub fn get_snapshot(&self) -> CompressionProgressSnapshot {
        self.snapshot
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }
}

#[allow(clippy::too_many_arguments)]
pub fn make_progress_event(
    job_id: &str,
    document_id: &str,
    file_name: &str,
    stage: CompressionStage,
    indeterminate: bool,
    percent: Option<f64>,
    current_page: Option<u32>,
    total_pages: Option<u32>,
    completed_docs: u32,
    total_docs: u32,
    started_at: Instant,
) -> CompressionProgressEvent {
    CompressionProgressEvent {
        job_id: job_id.to_string(),
        document_id: document_id.to_string(),
        file_name: file_name.to_string(),
        stage: stage.key().to_string(),
        stage_label: stage.label().to_string(),
        indeterminate,
        percent,
        current_page,
        total_pages,
        completed_docs,
        total_docs,
        elapsed_ms: started_at.elapsed().as_millis() as u64,
    }
}
