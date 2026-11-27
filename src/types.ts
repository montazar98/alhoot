export interface ImageMetadata {
  format: 'png' | 'jpeg' | 'pdf' | 'other';
  dpiX: number | null;
  dpiY: number | null;
  rawPhysBase64: string | null;
  rawIccpBase64: string | null;
}

export interface TemplateDocument {
  kind: 'image' | 'pdf';
  fileName: string;
  mimeType: string;
  fileSize: number;
  rawBytes: Uint8Array;
  metadata: ImageMetadata;
  /** Native image width in px, or PDF preview canvas width */
  nativeWidth: number;
  /** Native image height in px, or PDF preview canvas height */
  nativeHeight: number;
  /** Exact visual PDF page width in points (72 pt = 1 inch) */
  pdfPageWidthPt?: number;
  /** Exact visual PDF page height in points */
  pdfPageHeightPt?: number;
  pdfPageCount?: number;
  pdfPageIndex: number;
  imageElement?: HTMLImageElement;
  pdfPreviewCanvas?: HTMLCanvasElement;
  orientation: 'portrait' | 'landscape';
  paperLabel: string;
}

export type TextAlign = 'center' | 'right' | 'left';
export type ExportFormat = 'original' | 'png' | 'jpeg' | 'pdf';

export interface TextSettings {
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '700';
  fontStyle: 'normal' | 'italic';
  color: string;
  align: TextAlign;
  /** Horizontal position 0..100 (left to right) */
  xPercent: number;
  /** Vertical position 0..100 (top to bottom) */
  yPercent: number;
  autoFitWidth: boolean;
  maxWidthPercent: number;
  prefix: string;
  suffix: string;
}

export interface ExportOptions {
  format: ExportFormat;
  numberFiles: boolean;
  pdfRasterDpi: number;
}

export interface ExportProgress {
  running: boolean;
  current: number;
  total: number;
  currentName: string;
}

export interface ExportResult {
  success: boolean;
  savePath: string;
  totalBytes: number;
  entryCount: number;
}

export interface KotobAPI {
  platform: string;
  listSystemFonts: () => Promise<string[]>;
  pickCustomFont: () => Promise<
    | { canceled: true }
    | { canceled: false; name: string; ext: string; bytes: Uint8Array }
  >;
  openTemplateFile: () => Promise<
    | { canceled: true }
    | {
        canceled: false;
        fileName: string;
        filePath: string;
        mimeType: string;
        isPdf: boolean;
        fileSize: number;
        metadata: ImageMetadata;
        bytes: Uint8Array;
      }
  >;
  parseImageMetadata: (bytes: Uint8Array) => Promise<ImageMetadata>;
  openNamesTextFile: () => Promise<
    { canceled: true } | { canceled: false; content: string }
  >;
  beginExport: (payload: {
    defaultFileName: string;
    sourceBytes?: Uint8Array | null;
    sourceMeta?: ImageMetadata;
  }) => Promise<
    { canceled: true } | { canceled: false; sessionId: string; savePath: string }
  >;
  addImageToExport: (payload: {
    sessionId: string;
    filename: string;
    imageBytes: Uint8Array;
    outputFormat: 'png' | 'jpeg';
    metadata?: Partial<ImageMetadata>;
  }) => Promise<{ ok: boolean; count: number }>;
  addPdfToExport: (payload: {
    sessionId: string;
    filename: string;
    mode: 'pdf-source' | 'image-source';
    pageIndex?: number;
    overlayPngBytes: Uint8Array;
    rectNorm: { xNorm: number; yNorm: number; wNorm: number; hNorm: number };
    fallbackPngBytes?: Uint8Array;
    imageWidthPx?: number;
    imageHeightPx?: number;
    imageMime?: string;
  }) => Promise<{ ok: boolean; count: number }>;
  finishExport: (sessionId: string) => Promise<ExportResult>;
  abortExport: (sessionId: string) => Promise<{ ok: boolean }>;
  showInFolder: (filePath: string) => Promise<boolean>;
}

declare global {
  interface Window {
    kotobAPI?: KotobAPI;
    queryLocalFonts?: () => Promise<Array<{ family: string; fullName: string; style: string }>>;
  }
}
