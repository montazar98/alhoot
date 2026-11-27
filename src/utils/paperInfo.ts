import type { ExportFormat, TemplateDocument } from '../types';

/**
 * Detects standard paper size labels (A4, A3, A5, Letter) and orientation in Arabic.
 */
export function detectPaperInfo(
  width: number,
  height: number,
  kind: 'image' | 'pdf',
  dpiX?: number | null,
  dpiY?: number | null
): { orientation: 'portrait' | 'landscape'; paperLabel: string } {
  const orientation: 'portrait' | 'landscape' = width > height ? 'landscape' : 'portrait';
  const orientAr = orientation === 'landscape' ? 'أفقي' : 'عمودي';

  let wMm: number | null = null;
  let hMm: number | null = null;

  if (kind === 'pdf') {
    // PDF units are points (72 pt = 25.4 mm)
    wMm = (width * 25.4) / 72;
    hMm = (height * 25.4) / 72;
  } else if (dpiX && dpiX > 0) {
    wMm = (width * 25.4) / dpiX;
    hMm = (height * 25.4) / (dpiY || dpiX);
  }

  // Check physical mm sizes first if available
  if (wMm && hMm) {
    const shortMm = Math.min(wMm, hMm);
    const longMm = Math.max(wMm, hMm);

    if (Math.abs(shortMm - 210) <= 6 && Math.abs(longMm - 297) <= 6) {
      return { orientation, paperLabel: `A4 ${orientAr}` };
    }
    if (Math.abs(shortMm - 297) <= 8 && Math.abs(longMm - 420) <= 8) {
      return { orientation, paperLabel: `A3 ${orientAr}` };
    }
    if (Math.abs(shortMm - 148) <= 6 && Math.abs(longMm - 210) <= 6) {
      return { orientation, paperLabel: `A5 ${orientAr}` };
    }
    if (Math.abs(shortMm - 215.9) <= 6 && Math.abs(longMm - 279.4) <= 6) {
      return { orientation, paperLabel: `Letter ${orientAr}` };
    }
  }

  // Fallback: check aspect ratio against ISO A-series (√2 ≈ 1.4142)
  const ratio = Math.max(width, height) / Math.max(1, Math.min(width, height));
  if (Math.abs(ratio - Math.SQRT2) < 0.03) {
    return { orientation, paperLabel: `قياس A4 (${orientAr})` };
  }

  return { orientation, paperLabel: `قياس مخصص (${orientAr})` };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Resolves the actual file extension & format when "original" is selected.
 */
export function resolveEffectiveFormat(
  doc: TemplateDocument,
  requested: ExportFormat
): { format: 'png' | 'jpeg' | 'pdf'; ext: string; label: string } {
  if (requested === 'pdf') {
    return { format: 'pdf', ext: 'pdf', label: 'PDF' };
  }
  if (requested === 'png') {
    return { format: 'png', ext: 'png', label: 'PNG (بدون فقدان جودة)' };
  }
  if (requested === 'jpeg') {
    return { format: 'jpeg', ext: 'jpg', label: 'JPEG (جودة قصوى 100%)' };
  }

  // 'original' — match source document format and quality
  if (doc.kind === 'pdf') {
    return { format: 'pdf', ext: 'pdf', label: 'PDF (نفس الأصل 100%)' };
  }
  if (doc.mimeType === 'image/jpeg' || doc.mimeType === 'image/jpg') {
    return { format: 'jpeg', ext: 'jpg', label: 'JPG (جودة قصوى ونفس الدقة)' };
  }
  return { format: 'png', ext: 'png', label: 'PNG (نفس الدقة والجودة الأصلية)' };
}

/**
 * Sanitizes an Arabic/English name for safe cross-platform ZIP filenames (Windows & macOS).
 */
export function sanitizeFilename(rawName: string): string {
  const cleaned = rawName
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '');
  return cleaned || 'بدون-اسم';
}

/**
 * Builds unique safe filenames for every entry in the ZIP archive.
 */
export function buildUniqueFilenames(
  names: string[],
  ext: string,
  numberFiles: boolean
): string[] {
  const padLen = Math.max(2, String(names.length).length);
  const usedCounts = new Map<string, number>();

  return names.map((rawName, idx) => {
    const safeBase = sanitizeFilename(rawName);
    const prefix = numberFiles ? `${String(idx + 1).padStart(padLen, '0')} - ` : '';
    let base = `${prefix}${safeBase}`;
    const key = base.toLowerCase();
    const seen = usedCounts.get(key) || 0;
    usedCounts.set(key, seen + 1);
    if (seen > 0) {
      base = `${base} (${seen + 1})`;
    }
    return `${base}.${ext}`;
  });
}

export function parseNamesList(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
