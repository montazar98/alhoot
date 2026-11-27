const fs = require('fs');
const archiver = require('archiver');
const { injectPngMetadata, injectJpegDpi } = require('./imageMetadata.cjs');
const { stampOverlayOnPdf, createPdfFromImageAndOverlay } = require('./pdfProcessor.cjs');

/**
 * Streaming ZIP exporter session manager.
 * Keeps peak memory minimal by streaming each generated certificate straight into the ZIP on disk,
 * while preserving exact image DPI/ICC metadata or untouched PDF vector quality.
 */
const activeSessions = new Map();
let nextSessionSeq = 1;

function beginZipSession({ savePath, sourceBytes, sourceMeta }) {
  const sessionId = `zip_${Date.now()}_${nextSessionSeq++}`;
  const output = fs.createWriteStream(savePath);
  const archive = archiver('zip', {
    zlib: { level: 1 }, // Fast compression; PNG/JPG are already compressed, PDFs shrink cleanly
  });

  const finishedPromise = new Promise((resolve, reject) => {
    output.on('close', () => {
      resolve({
        totalBytes: archive.pointer(),
        savePath,
      });
    });
    output.on('error', reject);
    archive.on('error', reject);
  });

  archive.pipe(output);

  activeSessions.set(sessionId, {
    savePath,
    output,
    archive,
    finishedPromise,
    sourceBytes: sourceBytes ? Buffer.from(sourceBytes) : null,
    sourceMeta: sourceMeta || {},
    entryCount: 0,
  });

  return { sessionId, savePath };
}

async function addImageEntry({ sessionId, filename, imageBytes, outputFormat, metadata }) {
  const session = activeSessions.get(sessionId);
  if (!session) throw new Error('جلسة التصدير غير موجودة');

  let buf = Buffer.from(imageBytes);
  const meta = metadata || session.sourceMeta || {};

  if (outputFormat === 'png') {
    buf = injectPngMetadata(buf, {
      dpiX: meta.dpiX,
      dpiY: meta.dpiY,
      rawPhysBase64: meta.rawPhysBase64,
      rawIccpBase64: meta.rawIccpBase64,
    });
  } else if (outputFormat === 'jpeg') {
    buf = injectJpegDpi(buf, meta.dpiX, meta.dpiY);
  }

  session.archive.append(buf, { name: filename });
  session.entryCount++;
  return { ok: true, count: session.entryCount };
}

async function addPdfEntry({
  sessionId,
  filename,
  mode, // 'pdf-source' | 'image-source'
  pageIndex,
  overlayPngBytes,
  rectNorm,
  fallbackPngBytes,
  imageWidthPx,
  imageHeightPx,
  imageMime,
}) {
  const session = activeSessions.get(sessionId);
  if (!session) throw new Error('جلسة التصدير غير موجودة');

  let pdfBuf;
  const overlayBuf = overlayPngBytes ? Buffer.from(overlayPngBytes) : null;

  if (mode === 'pdf-source') {
    if (!session.sourceBytes) throw new Error('بيانات ملف PDF الأصلي غير متوفرة');
    pdfBuf = await stampOverlayOnPdf(session.sourceBytes, pageIndex || 0, overlayBuf, rectNorm);
  } else {
    // Original was an image; embed untouched original bytes (if PNG/JPG) or fallback PNG + overlay
    const meta = session.sourceMeta || {};
    const canEmbedOriginal =
      session.sourceBytes &&
      (imageMime === 'image/png' || imageMime === 'image/jpeg' || imageMime === 'image/jpg');

    const imgBytes = canEmbedOriginal ? session.sourceBytes : Buffer.from(fallbackPngBytes);
    const mime = canEmbedOriginal ? imageMime : 'image/png';

    pdfBuf = await createPdfFromImageAndOverlay(
      imgBytes,
      mime,
      imageWidthPx,
      imageHeightPx,
      meta.dpiX,
      meta.dpiY,
      overlayBuf,
      rectNorm
    );
  }

  session.archive.append(pdfBuf, { name: filename });
  session.entryCount++;
  return { ok: true, count: session.entryCount };
}

async function finishZipSession(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) throw new Error('جلسة التصدير غير موجودة');

  try {
    await session.archive.finalize();
    const result = await session.finishedPromise;
    return {
      success: true,
      savePath: result.savePath,
      totalBytes: result.totalBytes,
      entryCount: session.entryCount,
    };
  } finally {
    activeSessions.delete(sessionId);
  }
}

async function abortZipSession(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) return { ok: true };

  activeSessions.delete(sessionId);
  try {
    session.archive.abort();
    session.output.destroy();
    if (fs.existsSync(session.savePath)) {
      fs.unlinkSync(session.savePath);
    }
  } catch (err) {
    console.warn('[zipExporter] abort cleanup warning:', err.message);
  }
  return { ok: true };
}

module.exports = {
  beginZipSession,
  addImageEntry,
  addPdfEntry,
  finishZipSession,
  abortZipSession,
};
