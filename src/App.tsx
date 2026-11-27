import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Award, FolderUp, FileImage, FileText } from 'lucide-react';
import type {
  ExportOptions,
  ExportProgress,
  ExportResult,
  ImageMetadata,
  TemplateDocument,
  TextSettings,
} from './types';
import { Sidebar } from './components/Sidebar';
import { PreviewCanvas } from './components/PreviewCanvas';
import { FooterBar } from './components/FooterBar';
import {
  buildUniqueFilenames,
  detectPaperInfo,
  formatBytes,
  parseNamesList,
  resolveEffectiveFormat,
} from './utils/paperInfo';
import {
  imageElementToPngBytes,
  loadImageElementFromBytes,
  renderFullResImageBytes,
  renderTransparentTextOverlayForPdf,
} from './utils/canvasRenderer';
import { loadPdfPagePreview, renderPdfPageAtDpi } from './utils/pdfLoader';

const STORAGE_KEY = 'kotob_studio_settings_v1';

const DEFAULT_SETTINGS: TextSettings = {
  fontFamily: 'Geeza Pro',
  fontSize: 38,
  fontWeight: '700',
  fontStyle: 'normal',
  color: '#0f172a',
  align: 'center',
  xPercent: 50,
  yPercent: 48,
  autoFitWidth: false,
  maxWidthPercent: 82,
  prefix: '',
  suffix: '',
};

const PREFERRED_ARABIC_FONTS = [
  'Geeza Pro',
  'Cairo',
  'Tajawal',
  'Amiri',
  'Al Nile',
  'Damascus',
  'Traditional Arabic',
  'Sakkal Majalla',
  'Simplified Arabic',
  'Segoe UI',
  'Tahoma',
  'Arial',
];

function loadSavedSettings(): TextSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const App: React.FC = () => {
  const [doc, setDoc] = useState<TemplateDocument | null>(null);
  const [namesText, setNamesText] = useState<string>('');
  const [previewIndex, setPreviewIndex] = useState<number>(0);

  const [fonts, setFonts] = useState<string[]>([]);
  const [customFonts, setCustomFonts] = useState<string[]>([]);
  const [fontsLoading, setFontsLoading] = useState<boolean>(true);

  const [settings, setSettings] = useState<TextSettings>(loadSavedSettings);
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    format: 'original',
    numberFiles: false,
    pdfRasterDpi: 300,
  });

  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [progress, setProgress] = useState<ExportProgress>({
    running: false,
    current: 0,
    total: 0,
    currentName: '',
  });
  const [lastResult, setLastResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cancelFlagRef = useRef<boolean>(false);
  const activeSessionRef = useRef<string | null>(null);

  const names = useMemo(() => parseNamesList(namesText), [namesText]);

  // Persist user text preferences cleanly
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota
    }
  }, [settings]);

  // Keep previewIndex in bounds
  useEffect(() => {
    if (names.length === 0) {
      setPreviewIndex(0);
    } else if (previewIndex >= names.length) {
      setPreviewIndex(names.length - 1);
    }
  }, [names.length, previewIndex]);

  // Enumerate ALL system fonts (Electron OS scanner + Chromium Local Font Access API)
  useEffect(() => {
    let cancelled = false;
    async function loadAllFonts() {
      setFontsLoading(true);
      const set = new Set<string>();

      try {
        if (window.kotobAPI) {
          const osFonts = await window.kotobAPI.listSystemFonts();
          for (const f of osFonts) set.add(f);
        }
      } catch (err) {
        console.warn('OS font scan error:', err);
      }

      try {
        if (typeof window.queryLocalFonts === 'function') {
          const localFonts = await window.queryLocalFonts();
          for (const fd of localFonts) {
            if (fd.family && !fd.family.startsWith('.')) {
              set.add(fd.family.trim());
            }
          }
        }
      } catch (err) {
        console.warn('queryLocalFonts unavailable:', err);
      }

      const sorted = Array.from(set).sort((a, b) =>
        a.localeCompare(b, ['ar', 'en'], { sensitivity: 'base' })
      );

      if (!cancelled) {
        setFonts(sorted);
        setFontsLoading(false);

        // If saved/default font doesn't exist on this machine, pick the best installed Arabic font
        setSettings((prev) => {
          if (sorted.length === 0 || sorted.includes(prev.fontFamily)) return prev;
          const preferred = PREFERRED_ARABIC_FONTS.find((f) => sorted.includes(f));
          return { ...prev, fontFamily: preferred || sorted[0] };
        });
      }
    }

    loadAllFonts();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<TextSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateExportOptions = useCallback((patch: Partial<ExportOptions>) => {
    setExportOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  // Load either an Image or PDF into the workspace from raw bytes
  const loadTemplateFromRaw = useCallback(
    async (
      fileName: string,
      mimeType: string,
      rawBytes: Uint8Array,
      metadata: ImageMetadata
    ) => {
      setErrorMsg(null);
      setLastResult(null);
      const isPdf =
        mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

      try {
        if (isPdf) {
          const pdfInfo = await loadPdfPagePreview(rawBytes, 0, 1800);
          const paper = detectPaperInfo(pdfInfo.widthPt, pdfInfo.heightPt, 'pdf');
          setDoc({
            kind: 'pdf',
            fileName,
            mimeType: 'application/pdf',
            fileSize: rawBytes.byteLength,
            rawBytes,
            metadata: {
              format: 'pdf',
              dpiX: null,
              dpiY: null,
              rawPhysBase64: null,
              rawIccpBase64: null,
            },
            nativeWidth: pdfInfo.previewCanvas.width,
            nativeHeight: pdfInfo.previewCanvas.height,
            pdfPageWidthPt: pdfInfo.widthPt,
            pdfPageHeightPt: pdfInfo.heightPt,
            pdfPageCount: pdfInfo.pageCount,
            pdfPageIndex: pdfInfo.pageIndex,
            pdfPreviewCanvas: pdfInfo.previewCanvas,
            orientation: paper.orientation,
            paperLabel: paper.paperLabel,
          });
        } else {
          const img = await loadImageElementFromBytes(rawBytes, mimeType);
          const paper = detectPaperInfo(
            img.naturalWidth,
            img.naturalHeight,
            'image',
            metadata.dpiX,
            metadata.dpiY
          );
          setDoc({
            kind: 'image',
            fileName,
            mimeType,
            fileSize: rawBytes.byteLength,
            rawBytes,
            metadata,
            nativeWidth: img.naturalWidth,
            nativeHeight: img.naturalHeight,
            pdfPageIndex: 0,
            imageElement: img,
            orientation: paper.orientation,
            paperLabel: paper.paperLabel,
          });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر فتح الملف المحدد');
      }
    },
    []
  );

  const handleOpenTemplate = useCallback(async () => {
    if (!window.kotobAPI) return;
    const res = await window.kotobAPI.openTemplateFile();
    if (res.canceled) return;
    await loadTemplateFromRaw(res.fileName, res.mimeType, res.bytes, res.metadata);
  }, [loadTemplateFromRaw]);

  const handleChangePdfPage = useCallback(
    async (pageIndex: number) => {
      if (!doc || doc.kind !== 'pdf') return;
      try {
        const pdfInfo = await loadPdfPagePreview(doc.rawBytes, pageIndex, 1800);
        const paper = detectPaperInfo(pdfInfo.widthPt, pdfInfo.heightPt, 'pdf');
        setDoc((prev) =>
          prev
            ? {
                ...prev,
                nativeWidth: pdfInfo.previewCanvas.width,
                nativeHeight: pdfInfo.previewCanvas.height,
                pdfPageWidthPt: pdfInfo.widthPt,
                pdfPageHeightPt: pdfInfo.heightPt,
                pdfPageIndex: pdfInfo.pageIndex,
                pdfPreviewCanvas: pdfInfo.previewCanvas,
                orientation: paper.orientation,
                paperLabel: paper.paperLabel,
              }
            : null
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل الصفحة المحددة');
      }
    },
    [doc]
  );

  // Drag & drop support anywhere in window
  const handleDropFile = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (!file) return;

      const lower = file.name.toLowerCase();
      const allowed = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.pdf'];
      if (!allowed.some((ext) => lower.endsWith(ext))) {
        setErrorMsg('صيغة الملف غير مدعومة. يرجى اختيار صورة (PNG/JPG/WebP) أو ملف PDF.');
        return;
      }

      const buf = new Uint8Array(await file.arrayBuffer());
      const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
      let mime = file.type;
      if (!mime) {
        if (isPdf) mime = 'application/pdf';
        else if (lower.endsWith('.png')) mime = 'image/png';
        else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
        else if (lower.endsWith('.webp')) mime = 'image/webp';
        else mime = 'image/bmp';
      }

      let meta: ImageMetadata = {
        format: isPdf ? 'pdf' : 'other',
        dpiX: null,
        dpiY: null,
        rawPhysBase64: null,
        rawIccpBase64: null,
      };
      if (!isPdf && window.kotobAPI) {
        meta = await window.kotobAPI.parseImageMetadata(buf);
      }

      await loadTemplateFromRaw(file.name, mime, buf, meta);
    },
    [loadTemplateFromRaw]
  );

  const handleImportNamesFile = useCallback(async () => {
    if (!window.kotobAPI) return;
    const res = await window.kotobAPI.openNamesTextFile();
    if (res.canceled) return;
    // Support plain lines or first CSV column
    const parsedLines = res.content
      .split(/\r?\n/)
      .map((line) => line.split(',')[0].replace(/^["']|["']$/g, '').trim())
      .filter(Boolean);
    if (parsedLines.length > 0) {
      setNamesText((prev) => (prev.trim() ? `${prev.trim()}\n${parsedLines.join('\n')}` : parsedLines.join('\n')));
    }
  }, []);

  const handlePickCustomFont = useCallback(async () => {
    if (!window.kotobAPI) return;
    const res = await window.kotobAPI.pickCustomFont();
    if (res.canceled) return;
    try {
      const fontFace = new FontFace(res.name, res.bytes.buffer as ArrayBuffer);
      const loaded = await fontFace.load();
      document.fonts.add(loaded);
      setCustomFonts((prev) => (prev.includes(res.name) ? prev : [res.name, ...prev]));
      updateSettings({ fontFamily: res.name });
    } catch (err) {
      setErrorMsg('تعذر تحميل ملف الخط المختار. تأكد أنه ملف TTF أو OTF صالح.');
    }
  }, [updateSettings]);

  const handleJumpToLongestName = useCallback(() => {
    if (names.length === 0) return;
    let bestIdx = 0;
    let maxLen = 0;
    names.forEach((n, idx) => {
      if (n.length > maxLen) {
        maxLen = n.length;
        bestIdx = idx;
      }
    });
    setPreviewIndex(bestIdx);
  }, [names]);

  const handleCancelExport = useCallback(async () => {
    cancelFlagRef.current = true;
    if (activeSessionRef.current && window.kotobAPI) {
      await window.kotobAPI.abortExport(activeSessionRef.current);
      activeSessionRef.current = null;
    }
  }, []);

  // Batch generate every certificate at 100% original resolution/quality and stream into ZIP
  const handleStartExport = useCallback(async () => {
    if (!doc || names.length === 0 || !window.kotobAPI) return;

    setErrorMsg(null);
    setLastResult(null);
    cancelFlagRef.current = false;

    const effective = resolveEffectiveFormat(doc, exportOptions.format);
    const baseTemplateName = doc.fileName.replace(/\.[^.]+$/, '');
    const defaultZipName = `${baseTemplateName || 'كتب-الشكر'} (${names.length} نسخة).zip`;

    // Pass original bytes once when exporting PDF so main process keeps original PDF/image bit-for-bit intact
    const needsSourceBytesInMain = effective.format === 'pdf';
    const beginRes = await window.kotobAPI.beginExport({
      defaultFileName: defaultZipName,
      sourceBytes: needsSourceBytesInMain ? doc.rawBytes : null,
      sourceMeta: doc.metadata,
    });

    if (beginRes.canceled) return;
    const sessionId = beginRes.sessionId;
    activeSessionRef.current = sessionId;

    const filenames = buildUniqueFilenames(names, effective.ext, exportOptions.numberFiles);

    setProgress({
      running: true,
      current: 0,
      total: names.length,
      currentName: names[0],
    });

    let pdfRasterBg: { canvas: HTMLCanvasElement; widthPx: number; heightPx: number } | null = null;
    let fallbackImagePngBytes: Uint8Array | undefined;

    try {
      // Pre-render PDF background ONCE at target DPI if exporting PDF -> PNG/JPEG
      if (doc.kind === 'pdf' && effective.format !== 'pdf') {
        pdfRasterBg = await renderPdfPageAtDpi(
          doc.rawBytes,
          doc.pdfPageIndex,
          exportOptions.pdfRasterDpi
        );
      }

      // If exporting non-PNG/JPG image (e.g. WebP/BMP) to PDF, prepare lossless PNG once
      if (
        doc.kind === 'image' &&
        effective.format === 'pdf' &&
        doc.imageElement &&
        doc.mimeType !== 'image/png' &&
        doc.mimeType !== 'image/jpeg' &&
        doc.mimeType !== 'image/jpg'
      ) {
        fallbackImagePngBytes = await imageElementToPngBytes(doc.imageElement);
      }

      for (let i = 0; i < names.length; i++) {
        if (cancelFlagRef.current) {
          throw new Error('__CANCELLED__');
        }

        const name = names[i];
        const entryFilename = filenames[i];

        setProgress({
          running: true,
          current: i + 1,
          total: names.length,
          currentName: name,
        });

        // Yield one frame so the progress bar stays completely fluid
        await new Promise((r) => requestAnimationFrame(r));
        if (cancelFlagRef.current) throw new Error('__CANCELLED__');

        if (effective.format === 'pdf') {
          if (doc.kind === 'pdf') {
            const { pngBytes, rectNorm } = await renderTransparentTextOverlayForPdf(
              doc.pdfPageWidthPt!,
              doc.pdfPageHeightPt!,
              name,
              settings,
              true,
              600
            );
            await window.kotobAPI.addPdfToExport({
              sessionId,
              filename: entryFilename,
              mode: 'pdf-source',
              pageIndex: doc.pdfPageIndex,
              overlayPngBytes: pngBytes,
              rectNorm,
            });
          } else {
            const { pngBytes, rectNorm } = await renderTransparentTextOverlayForPdf(
              doc.nativeWidth,
              doc.nativeHeight,
              name,
              settings,
              false,
              600
            );
            await window.kotobAPI.addPdfToExport({
              sessionId,
              filename: entryFilename,
              mode: 'image-source',
              overlayPngBytes: pngBytes,
              rectNorm,
              fallbackPngBytes: fallbackImagePngBytes,
              imageWidthPx: doc.nativeWidth,
              imageHeightPx: doc.nativeHeight,
              imageMime: doc.mimeType,
            });
          }
        } else {
          // Image output (PNG lossless or JPEG 100%)
          if (doc.kind === 'image' && doc.imageElement) {
            const imgBytes = await renderFullResImageBytes(
              doc.imageElement,
              doc.nativeWidth,
              doc.nativeHeight,
              name,
              settings,
              effective.format
            );
            await window.kotobAPI.addImageToExport({
              sessionId,
              filename: entryFilename,
              imageBytes: imgBytes,
              outputFormat: effective.format,
              metadata: doc.metadata,
            });
          } else if (pdfRasterBg) {
            const imgBytes = await renderFullResImageBytes(
              pdfRasterBg.canvas,
              pdfRasterBg.widthPx,
              pdfRasterBg.heightPx,
              name,
              settings,
              effective.format
            );
            await window.kotobAPI.addImageToExport({
              sessionId,
              filename: entryFilename,
              imageBytes: imgBytes,
              outputFormat: effective.format,
              metadata: {
                dpiX: exportOptions.pdfRasterDpi,
                dpiY: exportOptions.pdfRasterDpi,
              },
            });
          }
        }
      }

      const result = await window.kotobAPI.finishExport(sessionId);
      activeSessionRef.current = null;
      setLastResult(result);
    } catch (err) {
      if (activeSessionRef.current) {
        await window.kotobAPI.abortExport(activeSessionRef.current);
        activeSessionRef.current = null;
      }
      if (!(err instanceof Error && err.message === '__CANCELLED__')) {
        setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الملف المضغوط');
      }
    } finally {
      if (pdfRasterBg) {
        pdfRasterBg.canvas.width = 0;
        pdfRasterBg.canvas.height = 0;
      }
      setProgress({ running: false, current: 0, total: 0, currentName: '' });
    }
  }, [doc, names, settings, exportOptions]);

  const isMac = window.kotobAPI?.platform === 'darwin';

  return (
    <div
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 select-none overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragOver(false);
      }}
      onDrop={handleDropFile}
    >
      {/* Top App Header */}
      <header
        className="h-12 shrink-0 bg-slate-950 border-b border-slate-800/90 flex items-center justify-between gap-4 app-drag"
        style={{ paddingRight: 16, paddingLeft: isMac ? 88 : 16 }}
      >
        <div className="flex items-center gap-2.5 app-no-drag">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-600/30">
            <Award className="w-4.5 h-4.5 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-100 leading-tight">
              الحوت
            </h1>
            <p className="text-[10px] text-slate-400">مُنشئ كتب الشكر والشهادات • جودة أصلية 100%</p>
          </div>
        </div>

        {/* Loaded Document Pill */}
        <div className="flex items-center gap-2.5 app-no-drag min-w-0">
          {doc && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs min-w-0">
              {doc.kind === 'pdf' ? (
                <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              ) : (
                <FileImage className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span className="text-slate-200 font-medium truncate max-w-[200px]">
                {doc.fileName}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-indigo-300 font-medium shrink-0">{doc.paperLabel}</span>
              <span className="text-slate-600">|</span>
              {doc.kind === 'image' ? (
                <span className="text-slate-400 font-mono text-[11px] shrink-0" dir="ltr">
                  {doc.nativeWidth}×{doc.nativeHeight}
                  {doc.metadata.dpiX ? ` • ${doc.metadata.dpiX} DPI` : ''}
                </span>
              ) : (
                <span className="text-slate-400 font-mono text-[11px] shrink-0">
                  {formatBytes(doc.fileSize)}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition shrink-0"
          >
            <FolderUp className="w-3.5 h-3.5 text-indigo-400" />
            {doc ? 'تغيير الملف' : 'اختيار صورة أو PDF'}
          </button>
        </div>
      </header>

      {/* Main Split Workspace (RTL: Sidebar on Right, Live Canvas on Left) */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          doc={doc}
          namesText={namesText}
          namesCount={names.length}
          previewText={names[previewIndex] || 'كتاب شكر وتقدير'}
          fonts={fonts}
          customFonts={customFonts}
          fontsLoading={fontsLoading}
          settings={settings}
          exportOptions={exportOptions}
          onChangeNamesText={setNamesText}
          onImportNamesFile={handleImportNamesFile}
          onUpdateSettings={updateSettings}
          onPickCustomFont={handlePickCustomFont}
          onUpdateExportOptions={updateExportOptions}
        />

        <PreviewCanvas
          doc={doc}
          names={names}
          previewIndex={previewIndex}
          settings={settings}
          isDragOver={isDragOver}
          onSelectPreviewIndex={setPreviewIndex}
          onJumpToLongestName={handleJumpToLongestName}
          onUpdatePosition={(xPercent, yPercent) => updateSettings({ xPercent, yPercent })}
          onOpenTemplate={handleOpenTemplate}
          onChangePdfPage={handleChangePdfPage}
        />
      </main>

      {/* Bottom Download Action Bar */}
      <FooterBar
        doc={doc}
        namesCount={names.length}
        exportOptions={exportOptions}
        progress={progress}
        lastResult={lastResult}
        errorMsg={errorMsg}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
        onShowInFolder={(p) => window.kotobAPI?.showInFolder(p)}
        onDismissMessage={() => setErrorMsg(null)}
      />
    </div>
  );
};

export default App;
