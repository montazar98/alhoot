import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Upload,
  FileImage,
  FileText,
  ZoomIn,
  ZoomOut,
  Maximize2,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Move,
} from 'lucide-react';
import type { TemplateDocument, TextSettings } from '../types';
import { drawNameOnContext, type RenderedTextBox } from '../utils/canvasRenderer';

interface PreviewCanvasProps {
  doc: TemplateDocument | null;
  names: string[];
  previewIndex: number;
  settings: TextSettings;
  isDragOver: boolean;
  onSelectPreviewIndex: (idx: number) => void;
  onJumpToLongestName: () => void;
  onUpdatePosition: (xPercent: number, yPercent: number) => void;
  onOpenTemplate: () => void;
  onChangePdfPage: (pageIndex: number) => void;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  doc,
  names,
  previewIndex,
  settings,
  isDragOver,
  onSelectPreviewIndex,
  onJumpToLongestName,
  onUpdatePosition,
  onOpenTemplate,
  onChangePdfPage,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textBoxRef = useRef<RenderedTextBox | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [fitSize, setFitSize] = useState<{ w: number; h: number }>({ w: 520, h: 735 });
  const [dragging, setDragging] = useState(false);
  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const dragOffsetRef = useRef<{ dxPct: number; dyPct: number }>({ dxPct: 0, dyPct: 0 });

  const currentName = names.length > 0
    ? names[Math.min(previewIndex, names.length - 1)]
    : 'الاسم التجريبي للشهادة';

  // Compute responsive fit-to-viewport dimensions whenever document or container size changes
  const recomputeFit = useCallback(() => {
    const el = viewportRef.current;
    if (!el || !doc) return;
    const availW = Math.max(240, el.clientWidth - 64);
    const availH = Math.max(240, el.clientHeight - 64);

    const docAspect = doc.nativeWidth / Math.max(1, doc.nativeHeight);
    let w = availW;
    let h = w / docAspect;
    if (h > availH) {
      h = availH;
      w = h * docAspect;
    }
    setFitSize({ w: Math.round(w), h: Math.round(h) });
  }, [doc]);

  useEffect(() => {
    recomputeFit();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(recomputeFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [recomputeFit]);

  // Reset zoom and scroll to fit when loading a new document
  useEffect(() => {
    setZoom(1);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  }, [doc?.fileName, doc?.pdfPageIndex]);

  const displayW = Math.round(fitSize.w * zoom);
  const displayH = Math.round(fitSize.h * zoom);

  // Render live WYSIWYG preview on HiDPI canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const backingW = Math.max(1, Math.round(displayW * dpr));
    const backingH = Math.max(1, Math.round(displayH * dpr));

    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, backingW, backingH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Draw background document (image or PDF preview canvas)
    if (doc.kind === 'image' && doc.imageElement) {
      ctx.drawImage(doc.imageElement, 0, 0, backingW, backingH);
    } else if (doc.kind === 'pdf' && doc.pdfPreviewCanvas) {
      ctx.drawImage(doc.pdfPreviewCanvas, 0, 0, backingW, backingH);
    }

    // Draw name text using the EXACT same renderer function as full-res export!
    const box = drawNameOnContext(ctx, backingW, backingH, currentName, settings);
    textBoxRef.current = box
      ? {
          left: box.left / dpr,
          top: box.top / dpr,
          width: box.width / dpr,
          height: box.height / dpr,
          anchorX: box.anchorX / dpr,
          anchorY: box.anchorY / dpr,
        }
      : null;

    // Draw subtle alignment guides when snapping during drag
    if (dragging) {
      ctx.save();
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.85)';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      if (snapGuideX) {
        ctx.beginPath();
        ctx.moveTo(backingW / 2, 0);
        ctx.lineTo(backingW / 2, backingH);
        ctx.stroke();
      }
      if (snapGuideY) {
        ctx.beginPath();
        ctx.moveTo(0, backingH / 2);
        ctx.lineTo(backingW, backingH / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw subtle dashed bounding frame around text on drag so user sees exact anchor
    if (box && dragging) {
      ctx.save();
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.75)';
      ctx.lineWidth = Math.max(1, dpr * 1.2);
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeRect(box.left, box.top, box.width, box.height);
      ctx.restore();
    }
  }, [doc, displayW, displayH, currentName, settings, dragging, snapGuideX, snapGuideY]);

  // Direct pointer dragging on canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const rect = canvas.getBoundingClientRect();
    const clickXPct = ((e.clientX - rect.left) / rect.width) * 100;
    const clickYPct = ((e.clientY - rect.top) / rect.height) * 100;

    // Keep relative offset from text anchor if user grabbed near the text; otherwise move directly
    const box = textBoxRef.current;
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const insideText =
      box &&
      localX >= box.left - 18 &&
      localX <= box.left + box.width + 18 &&
      localY >= box.top - 18 &&
      localY <= box.top + box.height + 18;

    if (insideText) {
      dragOffsetRef.current = {
        dxPct: settings.xPercent - clickXPct,
        dyPct: settings.yPercent - clickYPct,
      };
    } else {
      dragOffsetRef.current = { dxPct: 0, dyPct: 0 };
      onUpdatePosition(
        Math.round(Math.max(0, Math.min(100, clickXPct)) * 10) / 10,
        Math.round(Math.max(0, Math.min(100, clickYPct)) * 10) / 10
      );
    }

    canvas.setPointerCapture(e.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    let xPct = ((e.clientX - rect.left) / rect.width) * 100 + dragOffsetRef.current.dxPct;
    let yPct = ((e.clientY - rect.top) / rect.height) * 100 + dragOffsetRef.current.dyPct;

    xPct = Math.max(0, Math.min(100, xPct));
    yPct = Math.max(0, Math.min(100, yPct));

    // Gentle magnetic snap to center unless holding Shift
    const snapX = !e.shiftKey && Math.abs(xPct - 50) < 0.7;
    const snapY = !e.shiftKey && Math.abs(yPct - 50) < 0.7;
    if (snapX) xPct = 50;
    if (snapY) yPct = 50;

    setSnapGuideX(snapX);
    setSnapGuideY(snapY);

    onUpdatePosition(Math.round(xPct * 10) / 10, Math.round(yPct * 10) / 10);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging) return;
    setDragging(false);
    setSnapGuideX(false);
    setSnapGuideY(false);
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  if (!doc) {
    return (
      <div className="flex-1 canvas-backdrop flex items-center justify-center p-8 relative">
        <div
          onClick={onOpenTemplate}
          className={`max-w-lg w-full rounded-3xl border-2 border-dashed p-10 text-center cursor-pointer transition-all duration-200 ${
            isDragOver
              ? 'border-indigo-400 bg-indigo-500/15 scale-[1.01]'
              : 'border-slate-700/80 bg-slate-900/60 hover:border-indigo-500/70 hover:bg-slate-900/85'
          }`}
        >
          <div className="mx-auto w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-5">
            <Upload className="w-8 h-8 text-indigo-400" />
          </div>
          <h2 className="text-xl font-bold text-slate-100 mb-2">
            ضع صورة أو ملف PDF لكتاب الشكر هنا
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-6">
            اسحب وأفلت الملف مباشرة أو اضغط للاختيار — يدعم قياس A4 بالطول أو بالعرض أو أي قياس
            مع الحفاظ الكامل على الجودة والدقة والحجم الأصلي دون أي تغيير.
          </p>

          <div className="flex items-center justify-center gap-3 mb-6 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800/90 border border-slate-700/60">
              <FileImage className="w-3.5 h-3.5 text-emerald-400" />
              PNG / JPG / WebP
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800/90 border border-slate-700/60">
              <FileText className="w-3.5 h-3.5 text-rose-400" />
              PDF (طولي أو عرضي)
            </span>
          </div>

          <button
            type="button"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition"
          >
            <Upload className="w-4 h-4" />
            اختيار صورة أو ملف PDF
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 canvas-backdrop relative">
      {/* Top Preview Controls Strip */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-slate-800/80 bg-slate-950/60 backdrop-blur-sm text-xs shrink-0">
        <div className="flex items-center gap-2 text-slate-400">
          <Move className="w-3.5 h-3.5 text-indigo-400" />
          <span>يمكنك سحب النص مباشرة على الورقة أو استخدام السلايدارات الجانبية</span>
        </div>

        <div className="flex items-center gap-2">
          {doc.kind === 'pdf' && (doc.pdfPageCount || 1) > 1 && (
            <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800">
              <span className="text-slate-400">صفحة PDF:</span>
              <select
                value={doc.pdfPageIndex}
                onChange={(e) => onChangePdfPage(Number(e.target.value))}
                className="bg-transparent text-slate-100 focus:outline-none cursor-pointer"
              >
                {Array.from({ length: doc.pdfPageCount || 1 }, (_, i) => (
                  <option key={i} value={i} className="bg-slate-900">
                    {i + 1} / {doc.pdfPageCount}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))}
              title="تصغير"
              className="p-1 rounded hover:bg-slate-800 text-slate-300"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-11 text-center font-mono text-[11px] text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
              title="تكبير"
              className="p-1 rounded hover:bg-slate-800 text-slate-300"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="ملاءمة للشاشة"
              className="p-1 rounded hover:bg-slate-800 text-slate-300 border-r border-slate-800 pr-1.5 mr-0.5"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Document Viewport (LTR scrollbox + m-auto prevents RTL overflow clipping) */}
      <div
        ref={viewportRef}
        dir="ltr"
        className="flex-1 overflow-auto flex p-6 relative"
      >
        <div
          className={`relative m-auto shrink-0 overflow-hidden rounded-sm shadow-[0_24px_65px_rgba(0,0,0,0.65)] ring-1 ${
            isDragOver ? 'ring-2 ring-indigo-400' : 'ring-slate-700/70'
          }`}
          style={{ width: displayW, height: displayH }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: displayW, height: displayH }}
            className={`block rounded-sm select-none ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          />
        </div>
      </div>

      {/* Bottom Name Preview Switcher */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-t border-slate-800/80 bg-slate-950/75 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            disabled={names.length <= 1}
            onClick={() =>
              onSelectPreviewIndex(previewIndex <= 0 ? names.length - 1 : previewIndex - 1)
            }
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-600 disabled:opacity-40 text-slate-200 transition"
            title="الاسم السابق"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <div className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 truncate max-w-md">
            {names.length > 0 ? (
              <span>
                <span className="text-indigo-400 font-semibold ml-1.5">
                  ({Math.min(previewIndex + 1, names.length)} / {names.length})
                </span>
                {currentName}
              </span>
            ) : (
              <span className="text-slate-400">معاينة نص تجريبي (أضف الأسماء من الجانب)</span>
            )}
          </div>

          <button
            type="button"
            disabled={names.length <= 1}
            onClick={() =>
              onSelectPreviewIndex(previewIndex >= names.length - 1 ? 0 : previewIndex + 1)
            }
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-600 disabled:opacity-40 text-slate-200 transition"
            title="الاسم التالي"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={names.length <= 1}
          onClick={onJumpToLongestName}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 disabled:opacity-40 text-slate-200 transition shrink-0"
          title="معاينة أطول اسم في القائمة للتأكد من تناسق الحجم والحدود"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          معاينة أطول اسم
        </button>
      </div>
    </div>
  );
};
