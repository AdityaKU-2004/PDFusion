import React, { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import { isTauriRuntime } from '@/src/services/tauriBridge';

/**
 * Global drag-and-drop overlay supporting both Tauri native drag-drop events
 * and standard HTML5 file drag-and-drop on Dashboard & Document Viewer routes.
 */
export const GlobalDragDropOverlay: React.FC = () => {
  const location = useLocation();
  const { importBrowserFiles, importTauriPaths } = useDocumentImport();
  const [dragActive, setDragActive] = useState(false);
  const dragCounterRef = useRef(0);

  const isDropRoute =
    location.pathname === '/' || location.pathname === '/viewer';

  // Browser HTML5 drag-and-drop listeners
  useEffect(() => {
    if (!isDropRoute) {
      setDragActive(false);
      dragCounterRef.current = 0;
      return;
    }

    const hasFiles = (e: DragEvent): boolean => {
      if (!e.dataTransfer) return false;
      return Array.from(e.dataTransfer.types).includes('Files');
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setDragActive(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setDragActive(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = 0;
      setDragActive(false);
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (files.length > 0) {
        void importBrowserFiles(files, { openInViewer: true });
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importBrowserFiles, isDropRoute]);

  // Tauri 2 native window drag-and-drop listener
  useEffect(() => {
    if (!isTauriRuntime() || !isDropRoute) return;

    let unlisten: (() => void) | undefined;
    let active = true;

    void import('@tauri-apps/api/webviewWindow')
      .then(({ getCurrentWebviewWindow }) =>
        getCurrentWebviewWindow().onDragDropEvent((event) => {
          if (!active) return;
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            setDragActive(true);
          } else if (event.payload.type === 'leave') {
            setDragActive(false);
          } else if (event.payload.type === 'drop') {
            setDragActive(false);
            const paths = event.payload.paths;
            if (paths && paths.length > 0) {
              void importTauriPaths(paths, { openInViewer: true });
            }
          }
        })
      )
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Fallback to HTML5 drag events if Tauri dragDropEvent is unavailable
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [importTauriPaths, isDropRoute]);

  if (!dragActive || !isDropRoute) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6 backdrop-blur-[3px]"
    >
      <div className="flex w-full max-w-md flex-col items-center rounded-[var(--radius-xl)] border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-card)] px-8 py-10 text-center shadow-[var(--shadow-elevated)]">
        <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
          <FileUp className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
          Drop PDF Files to Open
        </h3>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Release to validate and open one or multiple PDFs locally in PDFusion.
        </p>
      </div>
    </div>
  );
};
