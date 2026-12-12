import React from 'react';
import {
  AlertTriangle,
  FileCheck2,
  Lock,
  Minimize2,
  Unlock,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import type {
  CompressionQueueItem,
  CompressionSettings,
} from '@/src/types';
import { getPresetDisplayName } from '@/src/utils/compressionPresets';
import { formatFileSize } from '@/src/utils/format';

interface CompressionInspectorPanelProps {
  item: CompressionQueueItem | null;
  settings: CompressionSettings;
  overwriteConfirmed: boolean;
  isCompressing: boolean;
  canCompress: boolean;
  onToggleOverwrite: (val: boolean) => void;
  onChangeOutputName: (itemId: string, name: string) => void;
  onUnlockItem: (item: CompressionQueueItem) => void;
  onCompressSingle: (item: CompressionQueueItem) => void;
}

export const CompressionInspectorPanel: React.FC<
  CompressionInspectorPanelProps
> = ({
  item,
  settings,
  overwriteConfirmed,
  isCompressing,
  canCompress,
  onToggleOverwrite,
  onChangeOutputName,
  onUnlockItem,
  onCompressSingle,
}) => {
  if (!item) {
    return (
      <aside className="surface-card flex flex-col items-center justify-center p-6 text-center">
        <FileCheck2 className="h-8 w-8 text-[var(--text-muted)]" />
        <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          Select a Document
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Click any PDF in the compression queue to inspect document details, compatibility notices, and output settings.
        </p>
      </aside>
    );
  }

  const info = item.info;
  const featureLabels: string[] = [];
  if (info?.features.hasSignatures) featureLabels.push('Digital Signatures');
  if (info?.features.hasForms) featureLabels.push('Interactive Forms');
  if (info?.features.hasAnnotations) featureLabels.push('Annotations');
  if (info?.features.hasBookmarks) featureLabels.push('Bookmarks');
  if (info?.features.hasLinks) featureLabels.push('Hyperlinks');
  if (info?.features.hasLayers) featureLabels.push('Layers');
  if (info?.features.hasAccessibilityTags) featureLabels.push('Accessibility Tags');
  if (info?.features.isPdfA) featureLabels.push('PDF/A');

  return (
    <aside className="surface-card space-y-5 p-5">
      {/* Original PDF Information */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Original PDF Information
        </h3>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
          <div className="col-span-2">
            <dt className="text-[11px] text-[var(--text-muted)]">Filename</dt>
            <dd
              title={item.fileName}
              className="mt-0.5 truncate font-medium text-[var(--text-primary)]"
            >
              {item.fileName}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] text-[var(--text-muted)]">Original Size</dt>
            <dd className="font-mono-tabular mt-0.5 font-semibold text-[var(--text-primary)]">
              {formatFileSize(item.sizeBytes)}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] text-[var(--text-muted)]">Pages</dt>
            <dd className="font-mono-tabular mt-0.5 font-semibold text-[var(--text-primary)]">
              {item.pageCount}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] text-[var(--text-muted)]">
              Page Dimensions
            </dt>
            <dd className="font-mono-tabular mt-0.5 text-[var(--text-secondary)]">
              {info?.firstPageWidthPt && info?.firstPageHeightPt
                ? `${Math.round(info.firstPageWidthPt)} × ${Math.round(info.firstPageHeightPt)} pt`
                : 'Unavailable'}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] text-[var(--text-muted)]">Encryption</dt>
            <dd className="mt-0.5 flex items-center gap-1 text-[var(--text-secondary)]">
              {item.encrypted ? (
                <>
                  {item.sessionPassword ? (
                    <Unlock className="h-3 w-3 text-[var(--success-fg)]" />
                  ) : (
                    <Lock className="h-3 w-3 text-[var(--warning-fg)]" />
                  )}
                  <span>
                    {item.sessionPassword ? 'Unlocked (Memory)' : 'Locked'}
                  </span>
                </>
              ) : (
                <span>Unencrypted</span>
              )}
            </dd>
          </div>

          <div className="col-span-2">
            <dt className="text-[11px] text-[var(--text-muted)]">File Path</dt>
            <dd
              title={item.filePath}
              className="font-mono-tabular mt-0.5 truncate text-[11px] text-[var(--text-secondary)]"
            >
              {item.filePath}
            </dd>
          </div>
        </dl>

        {featureLabels.length > 0 ? (
          <div className="border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-muted)]">
              Detected structures:{' '}
            </span>
            <span>{featureLabels.join(' · ')}</span>
          </div>
        ) : null}
      </div>

      {/* Compatibility Warnings */}
      {info && info.warnings.length > 0 ? (
        <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--warning-fg)]/35 bg-[var(--warning-fg)]/8 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]" />
            <span>PDF Compatibility Notice</span>
          </div>
          <ul className="space-y-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {info.warnings.map((w, idx) => (
              <li key={idx}>• {w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Compression Configuration Summary */}
      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-xs">
        <h4 className="font-semibold text-[var(--text-primary)]">
          Compression Configuration
        </h4>

        <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-[11px]">
          <div>
            <span className="text-[var(--text-muted)]">Active Preset</span>
            <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {getPresetDisplayName(settings.presetId)}
            </p>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Image Resolution</span>
            <p className="font-mono-tabular mt-0.5 text-[var(--text-primary)]">
              {settings.presetId === 'lossless'
                ? 'Original (No Downsample)'
                : `${settings.colorDpi} / ${settings.grayDpi} / ${settings.monoDpi} DPI`}
            </p>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">JPEG Quality</span>
            <p className="font-mono-tabular mt-0.5 text-[var(--text-primary)]">
              {settings.presetId === 'lossless'
                ? 'N/A (Flate lossless)'
                : settings.jpegQuality}
            </p>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">PDF Compatibility</span>
            <p className="font-mono-tabular mt-0.5 text-[var(--text-primary)]">
              PDF {settings.compatibilityLevel}
              {settings.compatibilityMode ? ' · Compat' : ''}
            </p>
          </div>
        </div>

        {/* Approximate Size Estimate only when meaningful */}
        {info?.estimatedCompressedMinBytes && info?.estimatedCompressedMaxBytes ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">
                Approximate output range:
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {formatFileSize(info.estimatedCompressedMinBytes)} –{' '}
                {formatFileSize(info.estimatedCompressedMaxBytes)}
              </span>
            </div>
            {info.estimateBasis ? (
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                {info.estimateBasis}
              </p>
            ) : null}
          </div>
        ) : info?.estimateBasis ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            {info.estimateBasis}
          </p>
        ) : null}
      </div>

      {/* Output Filename & Safe Overwrite Option */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
            Default Output Filename
          </label>
          <input
            type="text"
            disabled={isCompressing}
            value={item.customOutputName}
            onChange={(e) => onChangeOutputName(item.id, e.target.value)}
            className="font-mono-tabular h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--text-secondary)]">
            Allow overwriting existing output
          </span>
          <Switch
            checked={overwriteConfirmed}
            disabled={isCompressing}
            onChange={onToggleOverwrite}
            label="Allow overwriting existing output file"
          />
        </div>

        {item.status === 'password-required' ? (
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            leftIcon={<Lock className="h-4 w-4" />}
            onClick={() => onUnlockItem(item)}
          >
            Enter PDF Password to Continue
          </Button>
        ) : (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            leftIcon={<Minimize2 className="h-4 w-4" />}
            disabled={!canCompress || isCompressing}
            onClick={() => onCompressSingle(item)}
          >
            Compress PDF
          </Button>
        )}
      </div>
    </aside>
  );
};
