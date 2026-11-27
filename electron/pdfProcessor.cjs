const { PDFDocument, degrees } = require('pdf-lib');

/**
 * Stamps a high-DPI (600 DPI) transparent text-only PNG overlay onto an untouched copy
 * of the original PDF (preserving 100% of original PDF vectors, embedded images, fonts,
 * and exact page dimensions/MediaBox/CropBox), OR embeds an untouched original image
 * into a PDF page matching its exact physical size with the transparent text overlay on top.
 *
 * Properly accounts for PDF page rotation (0, 90, 180, 270) and CropBox offsets so the text
 * lands in the exact sub-pixel visual spot shown in the live preview!
 */

/**
 * @param {Buffer} originalPdfBytes - Untouched original PDF bytes
 * @param {number} pageIndex - 0-based page index where text should be placed
 * @param {Buffer} overlayPngBytes - Tight-cropped 600 DPI transparent PNG containing ONLY the name text
 * @param {{ xNorm: number, yNorm: number, wNorm: number, hNorm: number }} rectNorm
 *   Normalized visual box in [0..1] relative to the visual (post-rotation) CropBox/MediaBox,
 *   measured from top-left (canvas coordinate convention).
 */
async function stampOverlayOnPdf(originalPdfBytes, pageIndex, overlayPngBytes, rectNorm) {
  const pdfDoc = await PDFDocument.load(originalPdfBytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  const pages = pdfDoc.getPages();
  const safeIndex = Math.min(Math.max(0, pageIndex || 0), pages.length - 1);
  const page = pages[safeIndex];

  if (!overlayPngBytes || overlayPngBytes.length === 0 || !rectNorm || rectNorm.wNorm <= 0 || rectNorm.hNorm <= 0) {
    return Buffer.from(await pdfDoc.save());
  }

  const pngImage = await pdfDoc.embedPng(overlayPngBytes);

  // Use CropBox if present, otherwise MediaBox (matches what pdf.js displays visually)
  const cropBox = page.getCropBox() || page.getMediaBox();
  const boxX = cropBox.x;
  const boxY = cropBox.y;
  const rawW = cropBox.width;
  const rawH = cropBox.height;

  const rotAngle = ((page.getRotation().angle % 360) + 360) % 360;
  const isRotated90or270 = rotAngle === 90 || rotAngle === 270;

  // Visual dimensions as seen by the user in pdf.js
  const visW = isRotated90or270 ? rawH : rawW;
  const visH = isRotated90or270 ? rawW : rawH;

  // Visual coordinates (top-left origin -> convert to visual bottom-left origin)
  const vx = rectNorm.xNorm * visW;
  const vyFromTop = rectNorm.yNorm * visH;
  const vw = rectNorm.wNorm * visW;
  const vh = rectNorm.hNorm * visH;
  const vy = visH - vyFromTop - vh; // visual bottom-left Y

  // Map visual bottom-left rectangle into unrotated PDF page coordinate space
  let drawX, drawY, drawRotate;
  if (rotAngle === 0) {
    drawX = boxX + vx;
    drawY = boxY + vy;
    drawRotate = degrees(0);
  } else if (rotAngle === 90) {
    // Page rotated 90° CW: visual +X goes along raw -Y, visual +Y goes along raw +X
    // A point (vx, vy) in visual space maps to raw (boxX + vy, boxY + rawH - vx).
    // For drawImage rotated by +90° CCW? Wait: PDF rotation is CCW!
    // Let's derive exact mapping for PDF page rotation (which is CLOCKWISE per PDF spec §7.7.3.3):
    // When /Rotate is 90 (90° CW):
    //   Raw (0, 0) [bottom-left] moves to visual TOP-LEFT (0, visH)
    //   Raw +X moves to visual DOWN (-Y)
    //   Raw +Y moves to visual RIGHT (+X)
    //   Wait: check! Standard rectangle (x:0..W, y:0..H) rotated 90° CW:
    //   Old bottom-left (0,0) -> new top-left (0, W)
    //   Old bottom-right (W,0) -> new bottom-left (0, 0)
    //   Old top-left (0,H) -> new top-right (H, W)
    //   So visual_x = raw_y, visual_y = W - raw_x  =>  raw_x = rawW - visual_y, raw_y = visual_x.
    //   Image local +X (width vw) should point along visual +X (raw +Y), so rotate image +90° CCW!
    //   With rotate = +90° CCW, local (0,0) -> (drawX, drawY), local (vw, 0) -> (drawX, drawY + vw),
    //   local (0, vh) -> (drawX - vh, drawY).
    //   So image spans raw_x in [drawX - vh, drawX] and raw_y in [drawY, drawY + vw].
    //   We want raw_x in [rawW - (vy + vh), rawW - vy] and raw_y in [vx, vx + vw].
    //   Therefore drawX = boxX + rawW - vy, drawY = boxY + vx, rotate = +90°!
    drawX = boxX + rawW - vy;
    drawY = boxY + vx;
    drawRotate = degrees(90);
  } else if (rotAngle === 180) {
    // /Rotate 180°: visual_x = rawW - raw_x, visual_y = rawH - raw_y
    // Image rotated 180° spans [drawX - vw, drawX] x [drawY - vh, drawY]
    drawX = boxX + rawW - vx;
    drawY = boxY + rawH - vy;
    drawRotate = degrees(180);
  } else {
    // /Rotate 270° (90° CCW):
    //   Old bottom-left (0,0) -> new bottom-right (H, 0)
    //   Old bottom-right (W,0) -> new top-right (H, W)
    //   Old top-left (0,H) -> new bottom-left (0, 0)
    //   So visual_x = rawH - raw_y, visual_y = raw_x => raw_x = visual_y, raw_y = rawH - visual_x.
    //   Image rotated -90° (270° CCW): local (vw,0) -> (drawX, drawY - vw), local (0,vh) -> (drawX + vh, drawY).
    //   Spans raw_x in [drawX, drawX + vh] and raw_y in [drawY - vw, drawY].
    //   We want raw_x in [vy, vy + vh] and raw_y in [rawH - (vx + vw), rawH - vx].
    drawX = boxX + vy;
    drawY = boxY + rawH - vx;
    drawRotate = degrees(-90);
  }

  page.drawImage(pngImage, {
    x: drawX,
    y: drawY,
    width: vw,
    height: vh,
    rotate: drawRotate,
  });

  const saved = await pdfDoc.save();
  return Buffer.from(saved);
}

/**
 * Creates a PDF from an untouched original image (PNG or JPEG) with exact physical A4/DPI dimensions,
 * and overlays the high-DPI transparent text PNG on top — zero re-compression of the original image!
 */
async function createPdfFromImageAndOverlay(
  originalImageBytes,
  imageMime,
  imageWidthPx,
  imageHeightPx,
  dpiX,
  dpiY,
  overlayPngBytes,
  rectNorm
) {
  const pdfDoc = await PDFDocument.create();

  // Compute exact physical size in PDF points (72 pt = 1 inch)
  // If original image has DPI metadata, use it; otherwise scale to fit A4 (595.28 x 841.89 pt) matching orientation
  let pageW, pageH;
  if (dpiX && dpiX > 0) {
    pageW = (imageWidthPx * 72) / dpiX;
    pageH = (imageHeightPx * 72) / (dpiY || dpiX);
  } else {
    // Default proportional to A4 long side (841.89 pt)
    const longSide = Math.max(imageWidthPx, imageHeightPx);
    const scale = 841.89 / longSide;
    pageW = imageWidthPx * scale;
    pageH = imageHeightPx * scale;
  }

  const page = pdfDoc.addPage([pageW, pageH]);

  let bgImage;
  if (imageMime === 'image/jpeg' || imageMime === 'image/jpg') {
    bgImage = await pdfDoc.embedJpg(originalImageBytes);
  } else {
    bgImage = await pdfDoc.embedPng(originalImageBytes);
  }

  page.drawImage(bgImage, {
    x: 0,
    y: 0,
    width: pageW,
    height: pageH,
  });

  if (overlayPngBytes && overlayPngBytes.length > 0 && rectNorm && rectNorm.wNorm > 0 && rectNorm.hNorm > 0) {
    const textImg = await pdfDoc.embedPng(overlayPngBytes);
    const vx = rectNorm.xNorm * pageW;
    const vw = rectNorm.wNorm * pageW;
    const vh = rectNorm.hNorm * pageH;
    const vy = pageH - rectNorm.yNorm * pageH - vh;

    page.drawImage(textImg, {
      x: vx,
      y: vy,
      width: vw,
      height: vh,
    });
  }

  const saved = await pdfDoc.save();
  return Buffer.from(saved);
}

module.exports = {
  stampOverlayOnPdf,
  createPdfFromImageAndOverlay,
};
