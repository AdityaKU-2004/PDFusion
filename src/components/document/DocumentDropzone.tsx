import React, { useState } from 'react';
import { FolderOpen, Loader2, Upload } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import { useDocumentsStore } from '@/src/stores';

interface DocumentDropzoneProps {
  title?: string;
  subtitle?: string;
  openInViewer?: boolean;
  compact?: boolean;
}

export const DocumentDropzone: React.FC<DocumentDropzoneProps> = ({
  title = 'Drop PDF files here to import',
  subtitle = 'Select one or multiple local PDF documents. Original files remain untouched.',
  openInViewer = true,
  compact = false,
}) => {
  const { browseAndImport, importBrowserFiles } = useDocumentImport();
  const isImporting = useDocumentsStore((s) => s.isImporting);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          void importBrowserFiles(files, { openInViewer });
        }
      }}
      className={`flex flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed text-center transition-colors duration-150 ${
        compact ? 'px-5 py-7' : 'min-h-[250px] px-6 py-10'
      } ${
        isDragging
          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/40 hover:border-[var(--accent-secondary)]'
      }`}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--accent-primary)] shadow-sm">
        {isImporting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Upload className="h-5 w-5" />
        )}
      </div>

      <h3 className="mt-3.5 text-sm font-semibold text-[var(--text-primary)] sm:text-base">
        {isImporting ? 'Validating and loading PDFs...' : title}
      </h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {subtitle}
      </p>

      <div className="mt-5">
        <Button
          variant="primary"
          size="md"
          disabled={isImporting}
          leftIcon={<FolderOpen className="h-4 w-4" />}
          onClick={() => void browseAndImport({ openInViewer })}
        >
          Browse Files
        </Button>
      </div>
    </div>
  );
};
