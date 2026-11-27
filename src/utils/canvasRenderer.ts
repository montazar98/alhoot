import type { TemplateDocument, TextSettings } from '../types';

const A4_LONG_SIDE_PT = 841.89;
const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export interface RenderedTextBox {
  left: number;
  top: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}

export function formatDisplayName(rawName: string, settings: TextSettings): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  return `${settings.prefix || ''}${trimmed}${settings.suffix || ''}`;
}

/**
 * Computes consistent pixel font size proportional to the document's long side (equivalent to A4 pt).
 * Guarantees 100% WYSIWYG match between preview canvas, full-resolution image export, and PDF overlay!
 */
export function computePixelFontSize(
  fontSizePt: number,
  renderWidth: number,
  renderHeight: number
): number {
  const longSide = Math.max(renderWidth, renderHeight);
  return (fontSizePt / A4_LONG_SIDE_PT) * longSide;
}

function buildFontCss(
  pxSize: number,
  settings: TextSettings
): string {
  const escapedFamily = settings.fontFamily.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `${settings.fontStyle} ${settings.fontWeight} ${pxSize}px "${escapedFamily}", sans-serif`;
}

/**
 * Single source of truth for drawing the certificate name onto any 2D Canvas context
 * (preview canvas, full-resolution export canvas, or 600 DPI transparent PDF overlay canvas).
 */
export function drawNameOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rawName: string,
  settings: TextSettings
): RenderedTextBox | null {
  const text = formatDisplayName(rawName, settings);
  if (!text) return null;

  ctx.save();

  let pxFontSize = computePixelFontSize(settings.fontSize, width, height);
  ctx.font = buildFontCss(pxFontSize, settings);
  ctx.direction = ARABIC_REGEX.test(text) ? 'rtl' : 'ltr';
  ctx.textAlign = settings.align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = settings.color;

  // Optional auto-shrink for unusually long names
  if (settings.autoFitWidth) {
    const maxPx = width * (Math.max(20, Math.min(98, settings.maxWidthPercent)) / 100);
    const measured = ctx.measureText(text).width;
    if (measured > maxPx && measured > 0) {
      pxFontSize = pxFontSize * (maxPx / measured);
      ctx.font = buildFontCss(pxFontSize, settings);
    }
  }

  const anchorX = (settings.xPercent / 100) * width;
  const anchorY = (settings.yPercent / 100) * height;

  ctx.fillText(text, anchorX, anchorY);

  // Measure actual glyph bounds (with generous padding for Arabic calligraphy & diacritics)
  const metrics = ctx.measureText(text);
  const bboxLeft = Number.isFinite(metrics.actualBoundingBoxLeft)
    ? metrics.actualBoundingBoxLeft
    : settings.align === 'center'
      ? metrics.width / 2
      : settings.align === 'right'
        ? metrics.width
        : 0;
  const bboxRight = Number.isFinite(metrics.actualBoundingBoxRight)
    ? metrics.actualBoundingBoxRight
    : settings.align === 'center'
      ? metrics.width / 2
      : settings.align === 'left'
        ? metrics.width
        : 0;
  const ascent = Number.isFinite(metrics.actualBoundingBoxAscent) && metrics.actualBoundingBoxAscent > 0
    ? metrics.actualBoundingBoxAscent
    : pxFontSize * 0.72;
  const descent = Number.isFinite(metrics.actualBoundingBoxDescent) && metrics.actualBoundingBoxDescent > 0
    ? metrics.actualBoundingBoxDescent
    : pxFontSize * 0.35;

  ctx.restore();

  const padX = Math.max(8, pxFontSize * 0.14);
  const padY = Math.max(6, pxFontSize * 0.16);

  return {
    left: anchorX - bboxLeft - padX,
    top: anchorY - ascent - padY,
    width: bboxLeft + bboxRight + padX * 2,
    height: ascent + descent + padY * 2,
    anchorX,
    anchorY,
  };
}

/**
 * Renders the complete image at its EXACT native pixel dimensions (no downscaling or resizing)
 * and exports lossless PNG or maximum-quality JPEG bytes.
 */
export async function renderFullResImageBytes(
  sourceCanvasOrImage: HTMLImageElement | HTMLCanvasElement,
  nativeWidth: number,
  nativeHeight: number,
  rawName: string,
  settings: TextSettings,
  outputFormat: 'png' | 'jpeg'
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = nativeWidth;
  canvas.height = nativeHeight;

  const ctx = canvas.getContext('2d', { alpha: outputFormat === 'png' });
  if (!ctx) throw new Error('تعذر إنشاء سياق الرسم (Canvas 2D)');

  // For JPEG, fill white underneath in case source had transparency
  if (outputFormat === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, nativeWidth, nativeHeight);
  }

  // Exact 1:1 native pixel copy without interpolation blur
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvasOrImage, 0, 0, nativeWidth, nativeHeight);

  // Draw crisp anti-aliased name text at full native resolution
  ctx.imageSmoothingEnabled = true;
  drawNameOnContext(ctx, nativeWidth, nativeHeight, rawName, settings);

  const mime = outputFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
  const quality = outputFormat === 'jpeg' ? 1.0 : undefined;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('فشل تصدير الصورة'))),
      mime,
      quality
    );
  });

  // Release GPU backing buffer promptly for large 50+ batches
  canvas.width = 0;
  canvas.height = 0;

  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Renders ONLY the name text as a tight-cropped 600 DPI transparent PNG, along with its exact
 * normalized rectangle [0..1] on the page. Stamped onto the untouched original PDF via pdf-lib
 * so 100% of original PDF vectors/images stay bit-for-bit intact AND Arabic text is razor-sharp!
 */
export async function renderTransparentTextOverlayForPdf(
  docWidthRef: number,
  docHeightRef: number,
  rawName: string,
  settings: TextSettings,
  isPdfPoints: boolean,
  targetDpi = 600
): Promise<{
  pngBytes: Uint8Array;
  rectNorm: { xNorm: number; yNorm: number; wNorm: number; hNorm: number };
}> {
  const text = formatDisplayName(rawName, settings);
  if (!text) {
    return {
      pngBytes: new Uint8Array(0),
      rectNorm: { xNorm: 0, yNorm: 0, wNorm: 0, hNorm: 0 },
    };
  }

  // Virtual high-DPI page dimensions (for A4 at 600 DPI: ~4961 x 7016 px)
  let virtW: number;
  let virtH: number;
  if (isPdfPoints) {
    virtW = (docWidthRef / 72) * targetDpi;
    virtH = (docHeightRef / 72) * targetDpi;
  } else {
    // Scale proportionally to 600 DPI equivalent relative to A4 long side (7016 px)
    const longSide = Math.max(docWidthRef, docHeightRef);
    const scale = Math.max(1, 7016 / longSide);
    virtW = docWidthRef * scale;
    virtH = docHeightRef * scale;
  }

  // Step 1: Measure exact text metrics at virtual 600 DPI
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 4;
  measureCanvas.height = 4;
  const mCtx = measureCanvas.getContext('2d')!;

  let pxFontSize = computePixelFontSize(settings.fontSize, virtW, virtH);
  mCtx.font = buildFontCss(pxFontSize, settings);
  mCtx.direction = ARABIC_REGEX.test(text) ? 'rtl' : 'ltr';
  mCtx.textAlign = settings.align;
  mCtx.textBaseline = 'middle';

  if (settings.autoFitWidth) {
    const maxPx = virtW * (Math.max(20, Math.min(98, settings.maxWidthPercent)) / 100);
    const measured = mCtx.measureText(text).width;
    if (measured > maxPx && measured > 0) {
      pxFontSize = pxFontSize * (maxPx / measured);
      mCtx.font = buildFontCss(pxFontSize, settings);
    }
  }

  const metrics = mCtx.measureText(text);
  const anchorX = (settings.xPercent / 100) * virtW;
  const anchorY = (settings.yPercent / 100) * virtH;

  const leftExt = Math.max(
    Number.isFinite(metrics.actualBoundingBoxLeft) ? metrics.actualBoundingBoxLeft : 0,
    settings.align === 'center' ? metrics.width / 2 : settings.align === 'right' ? metrics.width : 0
  );
  const rightExt = Math.max(
    Number.isFinite(metrics.actualBoundingBoxRight) ? metrics.actualBoundingBoxRight : 0,
    settings.align === 'center' ? metrics.width / 2 : settings.align === 'left' ? metrics.width : 0
  );
  const ascExt = Math.max(
    Number.isFinite(metrics.actualBoundingBoxAscent) ? metrics.actualBoundingBoxAscent : 0,
    pxFontSize * 0.9
  );
  const descExt = Math.max(
    Number.isFinite(metrics.actualBoundingBoxDescent) ? metrics.actualBoundingBoxDescent : 0,
    pxFontSize * 0.55
  );

  // Generous margin so ornamental Arabic swashes, Thuluth/Diwani flourishes & diacritics never clip
  const marginX = Math.ceil(pxFontSize * 0.45);
  const marginY = Math.ceil(pxFontSize * 0.5);

  const cropLeft = Math.max(0, Math.floor(anchorX - leftExt - marginX));
  const cropTop = Math.max(0, Math.floor(anchorY - ascExt - marginY));
  const cropRight = Math.min(Math.ceil(virtW), Math.ceil(anchorX + rightExt + marginX));
  const cropBottom = Math.min(Math.ceil(virtH), Math.ceil(anchorY + descExt + marginY));

  const cropW = Math.max(2, cropRight - cropLeft);
  const cropH = Math.max(2, cropBottom - cropTop);

  // Step 2: Render ONLY the cropped text region onto a crisp transparent canvas
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = cropW;
  cropCanvas.height = cropH;
  const ctx = cropCanvas.getContext('2d', { alpha: true })!;

  ctx.clearRect(0, 0, cropW, cropH);
  ctx.font = buildFontCss(pxFontSize, settings);
  ctx.direction = ARABIC_REGEX.test(text) ? 'rtl' : 'ltr';
  ctx.textAlign = settings.align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = settings.color;
  ctx.fillText(text, anchorX - cropLeft, anchorY - cropTop);

  const blob = await new Promise<Blob>((resolve, reject) => {
    cropCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('فشل إنشاء طبقة النص الشفافة'))),
      'image/png'
    );
  });

  cropCanvas.width = 0;
  cropCanvas.height = 0;

  return {
    pngBytes: new Uint8Array(await blob.arrayBuffer()),
    rectNorm: {
      xNorm: cropLeft / virtW,
      yNorm: cropTop / virtH,
      wNorm: cropW / virtW,
      hNorm: cropH / virtH,
    },
  };
}

/**
 * Helper to load an HTMLImageElement from raw file bytes without modifying resolution.
 */
export function loadImageElementFromBytes(
  bytes: Uint8Array,
  mimeType: string
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذر قراءة ملف الصورة. تأكد من سلامة الملف وصيغته.'));
    };
    img.src = url;
  });
}

/**
 * Converts an arbitrary loaded image (e.g. WebP/BMP) to lossless PNG bytes for embedding into PDF.
 */
export async function imageElementToPngBytes(img: HTMLImageElement): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('فشل تحويل الصورة'))), 'image/png');
  });
  c.width = 0;
  c.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

export function getDocumentAspectDimensions(doc: TemplateDocument): { width: number; height: number } {
  if (doc.kind === 'pdf' && doc.pdfPageWidthPt && doc.pdfPageHeightPt) {
    return { width: doc.pdfPageWidthPt, height: doc.pdfPageHeightPt };
  }
  return { width: doc.nativeWidth, height: doc.nativeHeight };
}
