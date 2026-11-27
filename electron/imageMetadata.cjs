/**
 * Pure binary PNG & JPEG metadata parser / injector.
 * Preserves exact DPI (pHYs chunk for PNG, JFIF APP0 for JPEG) and ICC color profiles (iCCP)
 * so exported certificate images preserve their exact physical print dimensions (e.g., A4 @ 300 DPI)
 * and color accuracy without any degradation.
 */

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Precompute IEEE 802.3 CRC-32 table for PNG chunk checksums
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function makePhysChunkFromDpi(dpiX, dpiY) {
  const ppmX = Math.round(dpiX * 39.37007874);
  const ppmY = Math.round((dpiY || dpiX) * 39.37007874);
  const data = Buffer.alloc(9);
  data.writeUInt32BE(ppmX, 0);
  data.writeUInt32BE(ppmY, 4);
  data.writeUInt8(1, 8); // unit = meter
  return makePngChunk('pHYs', data);
}

function isPng(buf) {
  return buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG);
}

function isJpeg(buf) {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/**
 * Extracts DPI and raw color/resolution chunks from a PNG buffer.
 */
function extractPngMetadata(buf) {
  if (!isPng(buf)) return null;
  let offset = 8;
  let dpiX = null;
  let dpiY = null;
  let rawPhysChunk = null;
  let rawIccpChunk = null;
  let width = null;
  let height = null;

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > buf.length) break;

    if (type === 'IHDR' && length >= 8) {
      width = buf.readUInt32BE(offset + 8);
      height = buf.readUInt32BE(offset + 12);
    } else if (type === 'pHYs' && length === 9) {
      const ppuX = buf.readUInt32BE(offset + 8);
      const ppuY = buf.readUInt32BE(offset + 12);
      const unit = buf.readUInt8(offset + 16);
      rawPhysChunk = Buffer.from(buf.subarray(offset, chunkEnd));
      if (unit === 1 && ppuX > 0 && ppuY > 0) {
        dpiX = Math.round(ppuX / 39.37007874);
        dpiY = Math.round(ppuY / 39.37007874);
      }
    } else if (type === 'iCCP') {
      rawIccpChunk = Buffer.from(buf.subarray(offset, chunkEnd));
    } else if (type === 'IDAT' || type === 'IEND') {
      break;
    }

    offset = chunkEnd;
  }

  return {
    format: 'png',
    width,
    height,
    dpiX,
    dpiY,
    rawPhysBase64: rawPhysChunk ? rawPhysChunk.toString('base64') : null,
    rawIccpBase64: rawIccpChunk ? rawIccpChunk.toString('base64') : null,
  };
}

/**
 * Injects preserved pHYs (DPI) and iCCP (ICC profile) chunks into a freshly rendered PNG buffer.
 */
function injectPngMetadata(pngBuf, { dpiX, dpiY, rawPhysBase64, rawIccpBase64 } = {}) {
  if (!isPng(pngBuf)) return pngBuf;

  let physChunk = null;
  if (rawPhysBase64) {
    physChunk = Buffer.from(rawPhysBase64, 'base64');
  } else if (dpiX && dpiX > 0) {
    physChunk = makePhysChunkFromDpi(dpiX, dpiY || dpiX);
  }

  const iccpChunk = rawIccpBase64 ? Buffer.from(rawIccpBase64, 'base64') : null;
  if (!physChunk && !iccpChunk) return pngBuf;

  const chunks = [pngBuf.subarray(0, 8)];
  let offset = 8;
  let inserted = false;

  while (offset + 12 <= pngBuf.length) {
    const length = pngBuf.readUInt32BE(offset);
    const type = pngBuf.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > pngBuf.length) {
      chunks.push(pngBuf.subarray(offset));
      break;
    }

    const fullChunk = pngBuf.subarray(offset, chunkEnd);

    // Strip any default pHYs/iCCP/sRGB chunks if we are injecting original metadata
    if (type === 'pHYs' && physChunk) {
      offset = chunkEnd;
      continue;
    }
    if ((type === 'iCCP' || type === 'sRGB') && iccpChunk) {
      offset = chunkEnd;
      continue;
    }

    chunks.push(fullChunk);

    if (type === 'IHDR' && !inserted) {
      if (iccpChunk) chunks.push(iccpChunk);
      if (physChunk) chunks.push(physChunk);
      inserted = true;
    }

    offset = chunkEnd;
  }

  return Buffer.concat(chunks);
}

/**
 * Parses EXIF TIFF header inside JPEG APP1 to read XResolution / YResolution / ResolutionUnit.
 */
function parseExifDpi(segmentData) {
  // Must start with "Exif\0\0"
  if (segmentData.length < 14) return null;
  if (segmentData.subarray(0, 6).toString('ascii') !== 'Exif\0\0') return null;

  const tiffStart = 6;
  const endian = segmentData.subarray(tiffStart, tiffStart + 2).toString('ascii');
  const le = endian === 'II';
  if (!le && endian !== 'MM') return null;

  const readU16 = (off) => (le ? segmentData.readUInt16LE(off) : segmentData.readUInt16BE(off));
  const readU32 = (off) => (le ? segmentData.readUInt32LE(off) : segmentData.readUInt32BE(off));

  const ifd0Offset = readU32(tiffStart + 4);
  const ifdPos = tiffStart + ifd0Offset;
  if (ifdPos + 2 > segmentData.length) return null;

  const entryCount = readU16(ifdPos);
  let xRes = null;
  let yRes = null;
  let resUnit = 2; // 2 = inches (default per EXIF spec), 3 = cm

  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifdPos + 2 + i * 12;
    if (entryPos + 12 > segmentData.length) break;
    const tag = readU16(entryPos);
    const type = readU16(entryPos + 2);
    const valOrOff = readU32(entryPos + 8);

    if ((tag === 0x011a || tag === 0x011b) && type === 5) {
      // RATIONAL: two 32-bit unsigned ints
      const ratPos = tiffStart + valOrOff;
      if (ratPos + 8 <= segmentData.length) {
        const num = readU32(ratPos);
        const den = readU32(ratPos + 4);
        if (den > 0) {
          const val = num / den;
          if (tag === 0x011a) xRes = val;
          else yRes = val;
        }
      }
    } else if (tag === 0x0128) {
      resUnit = readU16(entryPos + 8);
    }
  }

  if (xRes && xRes > 0) {
    const factor = resUnit === 3 ? 2.54 : 1;
    return {
      dpiX: Math.round(xRes * factor),
      dpiY: Math.round((yRes || xRes) * factor),
    };
  }
  return null;
}

/**
 * Extracts DPI metadata from JPEG (checks JFIF APP0 and EXIF APP1).
 */
function extractJpegMetadata(buf) {
  if (!isJpeg(buf)) return null;
  let offset = 2;
  let jfifDpi = null;
  let exifDpi = null;

  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) break;
    // Skip padding 0xFF bytes
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;
    const marker = buf[offset++];

    // SOS or EOI -> stop scanning headers
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buf.length) break;

    const segData = buf.subarray(offset + 2, offset + segLen);

    if (marker === 0xe0 && segData.length >= 14 && segData.subarray(0, 5).toString('ascii') === 'JFIF\0') {
      const units = segData[7];
      const xDen = segData.readUInt16BE(8);
      const yDen = segData.readUInt16BE(10);
      if (units === 1 && xDen > 0 && yDen > 0) {
        jfifDpi = { dpiX: xDen, dpiY: yDen };
      } else if (units === 2 && xDen > 0 && yDen > 0) {
        jfifDpi = { dpiX: Math.round(xDen * 2.54), dpiY: Math.round(yDen * 2.54) };
      }
    } else if (marker === 0xe1 && !exifDpi) {
      exifDpi = parseExifDpi(segData);
    }

    offset += segLen;
  }

  // Prefer EXIF DPI when JFIF is 72/96 default or missing, otherwise JFIF
  const chosen = exifDpi || jfifDpi;
  return {
    format: 'jpeg',
    dpiX: chosen ? chosen.dpiX : null,
    dpiY: chosen ? chosen.dpiY : null,
    rawPhysBase64: null,
    rawIccpBase64: null,
  };
}

/**
 * Injects exact DPI into a JPEG buffer's JFIF APP0 header so print apps read exact physical size.
 */
function injectJpegDpi(jpegBuf, dpiX, dpiY) {
  if (!isJpeg(jpegBuf) || !dpiX || dpiX <= 0) return jpegBuf;
  const x = Math.min(65535, Math.max(1, Math.round(dpiX)));
  const y = Math.min(65535, Math.max(1, Math.round(dpiY || dpiX)));

  // Check if APP0 JFIF already starts at offset 2
  if (
    jpegBuf.length >= 20 &&
    jpegBuf[2] === 0xff &&
    jpegBuf[3] === 0xe0 &&
    jpegBuf.subarray(6, 11).toString('ascii') === 'JFIF\0'
  ) {
    const out = Buffer.from(jpegBuf);
    out[13] = 1; // units: pixels per inch
    out.writeUInt16BE(x, 14);
    out.writeUInt16BE(y, 16);
    return out;
  }

  // Otherwise insert a standard JFIF APP0 header immediately after SOI (0xFF 0xD8)
  const jfif = Buffer.alloc(18);
  jfif[0] = 0xff;
  jfif[1] = 0xe0;
  jfif.writeUInt16BE(16, 2); // length
  jfif.write('JFIF\0', 4, 'ascii');
  jfif[9] = 1; // major version
  jfif[10] = 1; // minor version
  jfif[11] = 1; // units = DPI
  jfif.writeUInt16BE(x, 12);
  jfif.writeUInt16BE(y, 14);
  jfif[16] = 0; // thumb width
  jfif[17] = 0; // thumb height

  return Buffer.concat([jpegBuf.subarray(0, 2), jfif, jpegBuf.subarray(2)]);
}

function extractImageMetadata(buf) {
  if (isPng(buf)) return extractPngMetadata(buf);
  if (isJpeg(buf)) return extractJpegMetadata(buf);
  return {
    format: 'other',
    dpiX: null,
    dpiY: null,
    rawPhysBase64: null,
    rawIccpBase64: null,
  };
}

module.exports = {
  extractImageMetadata,
  extractPngMetadata,
  injectPngMetadata,
  extractJpegMetadata,
  injectJpegDpi,
};
