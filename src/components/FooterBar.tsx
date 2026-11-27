import React from 'react';
import {
  Download,
  FolderOpen,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type {
  ExportOptions,
  ExportProgress,
  ExportResult,
  TemplateDocument,
} from '../types';
import { formatBytes, resolveEffectiveFormat } from '../utils/paperInfo';

interface FooterBarProps {
  doc: TemplateDocument | null;
  namesCount: number;
  exportOptions: ExportOptions;
  progress: ExportProgress;
  lastResult: ExportResult | null;
  errorMsg: string | null;
  onStartExport: () => void;
  onCancelExport: () => void;
  onShowInFolder: (filePath: string) => void;
  onDismissMessage: () => void;
}

export const FooterBar: React.FC<FooterBarProps> = ({
  doc,
  namesCount,
  exportOptions,
  progress,
  lastResult,
  errorMsg,
  onStartExport,
  onCancelExport,
  onShowInFolder,
  onDismissMessage,
}) => {
  const canExport = Boolean(doc) && namesCount > 0 && !progress.running;
  const effective = doc ? resolveEffectiveFormat(doc, exportOptions.format) : null;
  const pct =
    progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <footer className="shrink-0 bg-slate-950 border-t border-slate-800/90 px-5 py-3">
      {progress.running ? (
        <div className="flex items-center gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-200 font-medium flex items-center gap-2 truncate">
                <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
                جاري إنشاء النسخة {progress.current} من {progress.total}:{' '}
                <span className="text-indigo-300 truncate">{progress.currentName}</span>
              </span>
              <span className="font-mono text-indigo-300 font-semibold shrink-0 mr-2">
                {pct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-emerald-400 transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onCancelExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold transition shrink-0"
          >
            <XCircle className="w-4 h-4" />
            إلغاء
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4">
          {/* Left/Start Info or Status */}
          <div className="min-w-0 flex-1">
            {errorMsg ? (
              <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="truncate">{errorMsg}</span>
                <button
                  type="button"
                  onClick={onDismissMessage}
                  className="mr-auto text-rose-400 hover:text-rose-200 shrink-0"
                >
                  إغلاق
                </button>
              </div>
            ) : lastResult ? (
              <div className="flex items-center gap-3 text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">
                  تم إنشاء <strong>{lastResult.entryCount}</strong> نسخة بنجاح داخل الملف
                  المضغوط ({formatBytes(lastResult.totalBytes)})
                </span>
                <button
                  type="button"
                  onClick={() => onShowInFolder(lastResult.savePath)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-semibold transition shrink-0 mr-auto"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  فتح مكان الملف
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-400 flex items-center flex-wrap gap-x-3 gap-y-1">
                {doc ? (
                  <>
                    <span className="text-slate-200 font-medium">
                      {namesCount > 0
                        ? `جاهز لإنشاء ${namesCount} نسخة في ملف ZIP`
                        : 'أضف اسماً واحداً على الأقل في قائمة الأسماء للبدء'}
                    </span>
                    <span className="text-slate-600">•</span>
                    <span>الصيغة: {effective?.label}</span>
                    {doc.kind === 'image' && (
                      <>
                        <span className="text-slate-600">•</span>
                        <span dir="ltr">
                          {doc.nativeWidth} × {doc.nativeHeight} px
                          {doc.metadata.dpiX ? ` (${doc.metadata.dpiX} DPI)` : ''}
                        </span>
                      </>
                    )}
                    {doc.kind === 'pdf' && doc.pdfPageWidthPt && doc.pdfPageHeightPt && (
                      <>
                        <span className="text-slate-600">•</span>
                        <span>
                          {Math.round((doc.pdfPageWidthPt * 25.4) / 72)} ×{' '}
                          {Math.round((doc.pdfPageHeightPt * 25.4) / 72)} mm ({doc.paperLabel})
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <span>اختر صورة أو ملف PDF لكتاب الشكر، ثم أدخل الأسماء واضغط تنزيل</span>
                )}
              </div>
            )}
          </div>

          {/* Primary Download ZIP Button */}
          <button
            type="button"
            disabled={!canExport}
            onClick={onStartExport}
            className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-xl bg-gradient-to-l from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-bold shadow-lg shadow-indigo-600/25 transition shrink-0"
          >
            <Download className="w-4 h-4" />
            {namesCount > 0
              ? `تنزيل الملف المضغوط (${namesCount} نسخة .zip)`
              : 'تنزيل الملف المضغوط (.zip)'}
          </button>
        </div>
      )}
    </footer>
  );
};
