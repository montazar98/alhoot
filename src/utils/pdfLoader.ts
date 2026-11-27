import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPdfPageInfo {
  pageCount: number;
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  previewCanvas: HTMLCanvasElement;
}

/**
 * Renders a PDF page onto an HTMLCanvasElement at the desired target scale or DPI.
 * Always clones rawBytes via `.slice()` so PDF.js worker transfer never detaches the caller's Uint8Array!
 */
export async function loadPdfPagePreview(
  rawPdfBytes: Uint8Array,
  pageIndex = 0,
  targetPreviewMaxPx = 1800
): Promise<LoadedPdfPageInfo> {
  const loadingTask = pdfjsLib.getDocument({
    data: rawPdfBytes.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const safePageNum = Math.min(Math.max(1, pageIndex + 1), pdfDoc.numPages);
    const page = await pdfDoc.getPage(safePageNum);

    // scale = 1 gives exact visual page dimensions in PDF points (including page /Rotate & CropBox)
    const baseViewport = page.getViewport({ scale: 1 });
    const widthPt = baseViewport.width;
    const heightPt = baseViewport.height;

    const longSide = Math.max(widthPt, heightPt);
    const scale = Math.min(3.5, Math.max(1.5, targetPreviewMaxPx / longSide));
    const renderViewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(renderViewport.width);
    canvas.height = Math.round(renderViewport.height);
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport: renderViewport,
    }).promise;

    return {
      pageCount: pdfDoc.numPages,
      pageIndex: safePageNum - 1,
      widthPt,
      heightPt,
      previewCanvas: canvas,
    };
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Renders a PDF page at exact print DPI (e.g. 300 DPI => 2480 x 3508 px for A4)
 * when the user explicitly requests raster PNG/JPEG output from a PDF input.
 */
export async function renderPdfPageAtDpi(
  rawPdfBytes: Uint8Array,
  pageIndex = 0,
  dpi = 300
): Promise<{ canvas: HTMLCanvasElement; widthPx: number; heightPx: number }> {
  const loadingTask = pdfjsLib.getDocument({
    data: rawPdfBytes.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const safePageNum = Math.min(Math.max(1, pageIndex + 1), pdfDoc.numPages);
    const page = await pdfDoc.getPage(safePageNum);
    const scale = dpi / 72;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    return {
      canvas,
      widthPx: canvas.width,
      heightPx: canvas.height,
    };
  } finally {
    await pdfDoc.destroy();
  }
}
