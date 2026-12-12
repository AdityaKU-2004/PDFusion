import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type PageViewport } from 'pdfjs-dist';
import { renderPdfPageToCanvas } from '@/src/services/pdf/pdfRenderer';
import type { RedactionRegion, RedactionToolMode } from '@/src/types';
import {
  clampVisualRect,
  clientDomRectToVisualPoints,
  mergeLineRects,
  screenRectToVisualPoints,
  visualPointsToScreenRect,
  type VisualRect,
} from '@/src/utils/redactionCoordinates';

interface RedactPageCanvasProps {
  pdfProxy: PDFDocumentProxy;
  pageNumber: number;
  zoomScale: number;
  activeTool: RedactionToolMode;
  regions: RedactionRegion[];
  selectedRegionId: string | null;
  isPreviewMode: boolean;
  onSelectRegion: (id: string | null) => void;
  onAddRegion: (
    rect: VisualRect,
    sourceType: 'rectangle' | 'text',
    selectedText?: string
  ) => void;
  onAddRegionsBatch: (
    rects: VisualRect[],
    sourceType: 'text',
    selectedText?: string
  ) => void;
  onUpdateRegion: (
    id: string,
    patch: Partial<Pick<RedactionRegion, 'x' | 'y' | 'width' | 'height'>>,
    recordUndo?: boolean
  ) => void;
  onRemoveRegion: (id: string) => void;
}

type DragAction =
  | {
      kind: 'draw';
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | {
      kind: 'move';
      regionId: string;
      startClientX: number;
      startClientY: number;
      origRect: VisualRect;
      latestRect: VisualRect;
    }
  | {
      kind: 'resize';
      regionId: string;
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
      startClientX: number;
      startClientY: number;
      origRect: VisualRect;
      latestRect: VisualRect;
    };

interface PendingTextSelection {
  text: string;
  rects: VisualRect[];
  anchorX: number;
  anchorY: number;
}

function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 140 ? '#000000' : '#FFFFFF';
}

export const RedactPageCanvas: React.FC<RedactPageCanvasProps> = ({
  pdfProxy,
  pageNumber,
  zoomScale,
  activeTool,
  regions,
  selectedRegionId,
  isPreviewMode,
  onSelectRegion,
  onAddRegion,
  onAddRegionsBatch,
  onUpdateRegion,
  onRemoveRegion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [viewport, setViewport] = useState<PageViewport | null>(null);
  const [pageSizePts, setPageSizePts] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [dragAction, setDragAction] = useState<DragAction | null>(null);
  const [pendingTextSelection, setPendingTextSelection] =
    useState<PendingTextSelection | null>(null);
  const [rendering, setRendering] = useState(false);

  // Render PDF page + interactive TextLayer when page or zoom changes
  useEffect(() => {
    let cancelled = false;
    let renderHandle: ReturnType<typeof renderPdfPageToCanvas> | null = null;
    let textLayerInstance: TextLayer | null = null;

    const drawPage = async () => {
      if (!canvasRef.current) return;
      setRendering(true);
      setPendingTextSelection(null);

      try {
        const page: PDFPageProxy = await pdfProxy.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const baseVp = page.getViewport({ scale: 1.0 });
        const scaledVp = page.getViewport({ scale: zoomScale });
        setPageSizePts({ width: baseVp.width, height: baseVp.height });
        setViewport(scaledVp);

        renderHandle = renderPdfPageToCanvas(page, canvasRef.current, zoomScale, 0);
        await renderHandle.promise;
        if (cancelled) return;

        // Build PDF.js TextLayer for accurate text-to-PDF-point coordinate selection
        const textContainer = textLayerRef.current;
        if (textContainer) {
          textContainer.innerHTML = '';
          textContainer.style.setProperty('--scale-factor', String(scaledVp.scale));
          textContainer.style.width = `${Math.floor(scaledVp.width)}px`;
          textContainer.style.height = `${Math.floor(scaledVp.height)}px`;

          textLayerInstance = new TextLayer({
            textContentSource: page.streamTextContent(),
            container: textContainer,
            viewport: scaledVp,
          });
          await textLayerInstance.render();
        }
      } catch {
        // Ignore cancellation errors cleanly
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void drawPage();

    return () => {
      cancelled = true;
      renderHandle?.cancel();
      textLayerInstance?.cancel();
    };
  }, [pdfProxy, pageNumber, zoomScale]);

  // Clear browser selection if user switches away from Text selection tool
  useEffect(() => {
    if (activeTool !== 'text') {
      setPendingTextSelection(null);
      window.getSelection()?.removeAllRanges();
    }
  }, [activeTool]);

  const handleMouseUpTextLayer = useCallback(() => {
    if (activeTool !== 'text' || !viewport || !overlayRef.current) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPendingTextSelection(null);
      return;
    }

    const selectedStr = sel.toString().trim();
    if (!selectedStr) {
      setPendingTextSelection(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const textContainer = textLayerRef.current;
    if (textContainer && !textContainer.contains(range.commonAncestorContainer)) {
      return;
    }

    const containerRect = overlayRef.current.getBoundingClientRect();
    const clientRects = Array.from(range.getClientRects());
    const mapped: VisualRect[] = [];

    for (const cr of clientRects) {
      const converted = clientDomRectToVisualPoints(cr, containerRect, viewport);
      if (converted) {
        mapped.push(converted);
      }
    }

    const merged = mergeLineRects(mapped);
    if (merged.length === 0) {
      setPendingTextSelection(null);
      return;
    }

    const firstScreen = visualPointsToScreenRect(merged[0], zoomScale);
    setPendingTextSelection({
      text: selectedStr,
      rects: merged,
      anchorX: Math.max(8, Math.min(containerRect.width - 210, firstScreen.x)),
      anchorY: Math.max(8, firstScreen.y - 38),
    });
  }, [activeTool, viewport, zoomScale]);

  const confirmTextSelection = useCallback(() => {
    if (!pendingTextSelection) return;
    if (pendingTextSelection.rects.length === 1) {
      onAddRegion(pendingTextSelection.rects[0], 'text', pendingTextSelection.text);
    } else {
      onAddRegionsBatch(
        pendingTextSelection.rects,
        'text',
        pendingTextSelection.text
      );
    }
    setPendingTextSelection(null);
    window.getSelection()?.removeAllRanges();
  }, [onAddRegion, onAddRegionsBatch, pendingTextSelection]);

  const startDrawPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || activeTool !== 'rectangle' || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    onSelectRegion(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragAction({
      kind: 'draw',
      startX: x,
      startY: y,
      currentX: x,
      currentY: y,
    });
  };

  // Global move & finish handlers for drawing, moving, and resizing regions
  useEffect(() => {
    if (!dragAction) return;

    const onPointerMove = (e: PointerEvent) => {
      if (dragAction.kind === 'draw' && overlayRef.current) {
        const rect = overlayRef.current.getBoundingClientRect();
        const cx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const cy = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        setDragAction((prev) =>
          prev && prev.kind === 'draw'
            ? { ...prev, currentX: cx, currentY: cy }
            : prev
        );
      } else if (dragAction.kind === 'move') {
        const dxPts = (e.clientX - dragAction.startClientX) / zoomScale;
        const dyPts = (e.clientY - dragAction.startClientY) / zoomScale;
        const nextX = Math.max(
          0,
          Math.min(
            pageSizePts.width - dragAction.origRect.width,
            dragAction.origRect.x + dxPts
          )
        );
        const nextY = Math.max(
          0,
          Math.min(
            pageSizePts.height - dragAction.origRect.height,
            dragAction.origRect.y + dyPts
          )
        );
        const updated: VisualRect = {
          ...dragAction.origRect,
          x: Number(nextX.toFixed(2)),
          y: Number(nextY.toFixed(2)),
        };
        setDragAction((prev) =>
          prev && prev.kind === 'move' ? { ...prev, latestRect: updated } : prev
        );
        onUpdateRegion(dragAction.regionId, updated, false);
      } else if (dragAction.kind === 'resize') {
        const dxPts = (e.clientX - dragAction.startClientX) / zoomScale;
        const dyPts = (e.clientY - dragAction.startClientY) / zoomScale;
        let { x, y, width, height } = dragAction.origRect;
        const h = dragAction.handle;

        if (h.includes('e')) width = Math.max(8, width + dxPts);
        if (h.includes('s')) height = Math.max(8, height + dyPts);
        if (h.includes('w')) {
          const nextW = Math.max(8, width - dxPts);
          x = x + (width - nextW);
          width = nextW;
        }
        if (h.includes('n')) {
          const nextH = Math.max(8, height - dyPts);
          y = y + (height - nextH);
          height = nextH;
        }

        const clamped = clampVisualRect(
          { x, y, width, height },
          pageSizePts.width,
          pageSizePts.height,
          8
        );
        setDragAction((prev) =>
          prev && prev.kind === 'resize' ? { ...prev, latestRect: clamped } : prev
        );
        onUpdateRegion(dragAction.regionId, clamped, false);
      }
    };

    const onPointerUp = () => {
      if (dragAction.kind === 'draw') {
        const minX = Math.min(dragAction.startX, dragAction.currentX);
        const minY = Math.min(dragAction.startY, dragAction.currentY);
        const wPx = Math.abs(dragAction.currentX - dragAction.startX);
        const hPx = Math.abs(dragAction.currentY - dragAction.startY);
        if (wPx >= 6 && hPx >= 6) {
          const mapped = screenRectToVisualPoints(
            { x: minX, y: minY, width: wPx, height: hPx },
            zoomScale,
            pageSizePts.width,
            pageSizePts.height
          );
          onAddRegion(mapped, 'rectangle');
        }
      } else if (dragAction.kind === 'move' || dragAction.kind === 'resize') {
        // Restore original momentarily or record undo checkpoint cleanly by committing final change
        const moved =
          Math.abs(dragAction.latestRect.x - dragAction.origRect.x) > 0.2 ||
          Math.abs(dragAction.latestRect.y - dragAction.origRect.y) > 0.2 ||
          Math.abs(dragAction.latestRect.width - dragAction.origRect.width) > 0.2 ||
          Math.abs(dragAction.latestRect.height - dragAction.origRect.height) > 0.2;
        if (moved) {
          onUpdateRegion(dragAction.regionId, dragAction.latestRect, true);
        }
      }
      setDragAction(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragAction, onAddRegion, onUpdateRegion, pageSizePts, zoomScale]);

  const drawRectScreen =
    dragAction?.kind === 'draw'
      ? {
          left: Math.min(dragAction.startX, dragAction.currentX),
          top: Math.min(dragAction.startY, dragAction.currentY),
          width: Math.abs(dragAction.currentX - dragAction.startX),
          height: Math.abs(dragAction.currentY - dragAction.startY),
        }
      : null;

  const pageRegions = regions.filter((r) => r.pageNumber === pageNumber);

  return (
    <div className="relative flex flex-1 items-start justify-center overflow-auto bg-[var(--bg-main)] p-6">
      <div
        ref={overlayRef}
        onPointerDown={startDrawPointerDown}
        onClick={(e) => {
          if (e.target === overlayRef.current && activeTool === 'select') {
            onSelectRegion(null);
          }
        }}
        className={`relative shrink-0 bg-white shadow-[var(--shadow-elevated)] ring-1 ring-[var(--border-subtle)] ${
          activeTool === 'rectangle' ? 'cursor-crosshair' : 'cursor-default'
        }`}
        style={{
          width: viewport ? `${Math.floor(viewport.width)}px` : undefined,
          height: viewport ? `${Math.floor(viewport.height)}px` : undefined,
        }}
      >
        <canvas ref={canvasRef} className="block" />

        {/* PDF.js TextLayer active when Select Text tool is chosen */}
        <div
          ref={textLayerRef}
          onMouseUp={handleMouseUpTextLayer}
          className={`pdfusion-text-layer ${
            activeTool === 'text' ? 'pointer-events-auto' : 'pointer-events-none opacity-0'
          }`}
        />

        {/* Pending Text Selection Confirm Popover */}
        {pendingTextSelection ? (
          <div
            className="absolute z-30 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs shadow-[var(--shadow-elevated)]"
            style={{
              left: `${pendingTextSelection.anchorX}px`,
              top: `${pendingTextSelection.anchorY}px`,
            }}
          >
            <span className="max-w-[160px] truncate text-[var(--text-secondary)]">
              &ldquo;{pendingTextSelection.text}&rdquo;
            </span>
            <button
              type="button"
              onClick={confirmTextSelection}
              className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] bg-[#DC2626] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#B91C1C]"
            >
              <Check className="h-3 w-3" />
              <span>Mark Redact</span>
            </button>
          </div>
        ) : null}

        {/* Marked Redaction Region Overlays */}
        <div className="pointer-events-none absolute inset-0 z-10">
          {pageRegions.map((reg) => {
            const screen = visualPointsToScreenRect(reg, zoomScale);
            const isSelected = reg.id === selectedRegionId;
            const labelColor = getContrastTextColor(reg.fillColor);

            return (
              <div
                key={reg.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (activeTool === 'text') return;
                  onSelectRegion(reg.id);
                  if (e.button === 0) {
                    setDragAction({
                      kind: 'move',
                      regionId: reg.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origRect: {
                        x: reg.x,
                        y: reg.y,
                        width: reg.width,
                        height: reg.height,
                      },
                      latestRect: {
                        x: reg.x,
                        y: reg.y,
                        width: reg.width,
                        height: reg.height,
                      },
                    });
                  }
                }}
                style={{
                  left: `${screen.x}px`,
                  top: `${screen.y}px`,
                  width: `${screen.width}px`,
                  height: `${screen.height}px`,
                  backgroundColor: isPreviewMode
                    ? reg.fillColor
                    : 'rgba(220, 38, 38, 0.24)',
                  borderColor: isPreviewMode
                    ? reg.borderColor ?? reg.fillColor
                    : isSelected
                    ? '#EF4444'
                    : 'rgba(220, 38, 38, 0.85)',
                  borderWidth: isPreviewMode
                    ? reg.borderColor
                      ? `${reg.borderWidth}px`
                      : '1px'
                    : isSelected
                    ? '2px'
                    : '1.5px',
                  borderStyle: isPreviewMode ? 'solid' : 'solid',
                }}
                className="pointer-events-auto absolute flex items-center justify-center overflow-visible select-none transition-[box-shadow] duration-100"
              >
                {/* Preview Label inside box when preview is active or label is set */}
                {reg.label.trim() ? (
                  <span
                    style={{
                      color: isPreviewMode ? labelColor : '#FFFFFF',
                      fontSize: `${Math.max(8, Math.min(12, screen.height * 0.55))}px`,
                    }}
                    className={`truncate px-1 font-semibold tracking-wide ${
                      isPreviewMode ? '' : 'bg-[#DC2626]/85 rounded-xs'
                    }`}
                  >
                    {reg.label}
                  </span>
                ) : null}

                {/* Selection toolbar & 8 resize handles */}
                {isSelected && !isPreviewMode ? (
                  <>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRegion(reg.id);
                      }}
                      title="Delete selected redaction"
                      aria-label="Delete selected redaction"
                      className="absolute -right-2 -top-7 flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] bg-[#DC2626] text-white shadow-sm hover:bg-[#B91C1C]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>

                    {(
                      [
                        { h: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                        { h: 'n', cls: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
                        { h: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                        { h: 'e', cls: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                        { h: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
                        { h: 's', cls: 'left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize' },
                        { h: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
                        { h: 'w', cls: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                      ] as const
                    ).map(({ h, cls }) => (
                      <div
                        key={h}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDragAction({
                            kind: 'resize',
                            regionId: reg.id,
                            handle: h,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origRect: {
                              x: reg.x,
                              y: reg.y,
                              width: reg.width,
                              height: reg.height,
                            },
                            latestRect: {
                              x: reg.x,
                              y: reg.y,
                              width: reg.width,
                              height: reg.height,
                            },
                          });
                        }}
                        className={`absolute h-3 w-3 rounded-[2px] border border-[#DC2626] bg-white shadow-xs ${cls}`}
                      />
                    ))}
                  </>
                ) : null}
              </div>
            );
          })}

          {/* Translucent Rectangle Being Drawn */}
          {drawRectScreen && drawRectScreen.width > 2 && drawRectScreen.height > 2 ? (
            <div
              style={{
                left: `${drawRectScreen.left}px`,
                top: `${drawRectScreen.top}px`,
                width: `${drawRectScreen.width}px`,
                height: `${drawRectScreen.height}px`,
              }}
              className="absolute border-2 border-dashed border-[#DC2626] bg-[#DC2626]/20"
            >
              <span className="absolute -bottom-6 left-0 whitespace-nowrap rounded-[var(--radius-sm)] bg-[var(--bg-card)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--text-primary)] shadow-sm">
                {Math.round(drawRectScreen.width / zoomScale)} ×{' '}
                {Math.round(drawRectScreen.height / zoomScale)} pt
              </span>
            </div>
          ) : null}
        </div>

        {rendering ? (
          <div className="pointer-events-none absolute right-3 top-3 rounded-[var(--radius-sm)] bg-[var(--bg-card)]/90 px-2 py-1 text-[11px] text-[var(--text-secondary)] shadow-xs">
            Rendering page...
          </div>
        ) : null}
      </div>
    </div>
  );
};
