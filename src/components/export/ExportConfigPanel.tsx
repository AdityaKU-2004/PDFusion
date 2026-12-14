import React from 'react';
import { AlertTriangle, FolderOpen, Info } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import {
  resolveUniqueOutputFilename,
  sanitizeOutputFileName,
  useExportStore,
} from '@/src/stores';
import type {
  ExportOperationKind,
  ExportOutputOptions,
} from '@/src/types';
import { getExportCapabilityForOperation } from '@/src/types';

interface ExportConfigPanelProps {
  operation: ExportOperationKind;
  fileName: string;
  outputDirectory: string;
  options: ExportOutputOptions;
  onChangeFileName: (name: string) => void;
  onChangeOutputDirectory: (dir: string) => void;
  onChangeOptions: (patch: Partial<ExportOutputOptions>) => void;
  onBrowseDestination: () => void;
  compact?: boolean;
}

export const ExportConfigPanel: React.FC<ExportConfigPanelProps> = ({
  operation,
  fileName,
  outputDirectory,
  options,
  onChangeFileName,
  onChangeOutputDirectory,
  onChangeOptions,
  onBrowseDestination,
  compact = false,
}) => {
  const exportQueue = useExportStore((s) => s.exportQueue);
  const capability = getExportCapabilityForOperation(operation);

  const sanitizedPreview = sanitizeOutputFileName(fileName);
  const hasInvalidChars = /[\\/:*?"<>|\0]|\.\./.test(fileName);
  const queuedNames = exportQueue
    .filter(
      (j) =>
        j.status === 'pending' ||
        j.status === 'processing' ||
        j.status === 'validating'
    )
    .map((j) => j.outputFileName);
  const uniqueSuggestion = resolveUniqueOutputFilename(
    sanitizedPreview,
    queuedNames
  );
  const isDuplicateInQueue =
    uniqueSuggestion.toLowerCase() !== sanitizedPreview.toLowerCase();

  return (
    <div className="space-y-3.5 text-xs">
      <div className="space-y-1.5">
        <label
          htmlFor={`cfg-filename-${operation}`}
          className="block font-medium text-[var(--text-secondary)]"
        >
          Output filename
        </label>
        <input
          id={`cfg-filename-${operation}`}
          type="text"
          value={fileName}
          onChange={(e) => onChangeFileName(e.target.value)}
          placeholder="PDFusion_Output.pdf"
          className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
        {hasInvalidChars ? (
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--warning-fg)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Invalid path characters will be sanitized to{' '}
              <span className="font-mono-tabular">{sanitizedPreview}</span>.
            </span>
          </p>
        ) : isDuplicateInQueue ? (
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <span>
              Name matches an active queued export; queue will use{' '}
              <span className="font-mono-tabular">{uniqueSuggestion}</span>.
            </span>
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`cfg-dest-${operation}`}
          className="block font-medium text-[var(--text-secondary)]"
        >
          Save directory
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`cfg-dest-${operation}`}
            type="text"
            value={outputDirectory}
            onChange={(e) => onChangeOutputDirectory(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
            onClick={onBrowseDestination}
            className="whitespace-nowrap shrink-0"
          >
            Choose...
          </Button>
        </div>
      </div>

      {!compact ? (
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
          <p className="font-semibold text-[var(--text-primary)]">
            Advanced Export Options
          </p>

          {capability.supportsCompatibility ? (
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor={`cfg-pdf-ver-${operation}`}
                className="text-[var(--text-secondary)]"
              >
                PDF Compatibility Version
              </label>
              <select
                id={`cfg-pdf-ver-${operation}`}
                value={options.pdfCompatibility}
                onChange={(e) =>
                  onChangeOptions({
                    pdfCompatibility: e.target
                      .value as ExportOutputOptions['pdfCompatibility'],
                  })
                }
                className="h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono-tabular text-xs text-[var(--text-primary)]"
              >
                <option value="preserve">Preserve Source</option>
                <option value="pdf-1.4">PDF 1.4</option>
                <option value="pdf-1.5">PDF 1.5</option>
                <option value="pdf-1.7">PDF 1.7</option>
              </select>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-secondary)]">
              Allow overwriting destination file
            </span>
            <Switch
              label="Allow overwriting destination file"
              checked={options.overwrite}
              onChange={(checked) => onChangeOptions({ overwrite: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-secondary)]">
              Open in viewer after completion
            </span>
            <Switch
              label="Open in viewer after completion"
              checked={options.openAfterExport}
              onChange={(checked) =>
                onChangeOptions({ openAfterExport: checked })
              }
            />
          </div>

          <p className="border-t border-[var(--border-subtle)] pt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
            {capability.caveat}
          </p>
        </div>
      ) : null}
    </div>
  );
};
