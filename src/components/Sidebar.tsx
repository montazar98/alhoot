import React, { useState } from 'react';
import {
  Users,
  FileUp,
  Trash2,
  Bold,
  Italic,
  AlignRight,
  AlignCenter,
  AlignLeft,
  Sliders,
  Crosshair,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
} from 'lucide-react';
import type {
  ExportFormat,
  ExportOptions,
  TemplateDocument,
  TextSettings,
} from '../types';
import { FontPicker } from './FontPicker';

interface SidebarProps {
  doc: TemplateDocument | null;
  namesText: string;
  namesCount: number;
  previewText: string;
  fonts: string[];
  customFonts: string[];
  fontsLoading: boolean;
  settings: TextSettings;
  exportOptions: ExportOptions;
  onChangeNamesText: (text: string) => void;
  onImportNamesFile: () => void;
  onUpdateSettings: (patch: Partial<TextSettings>) => void;
  onPickCustomFont: () => void;
  onUpdateExportOptions: (patch: Partial<ExportOptions>) => void;
}

const COLOR_SWATCHES = [
  { hex: '#0f172a', label: 'أسود ملكي' },
  { hex: '#1e3a5f', label: 'كحلي رسمي' },
  { hex: '#8a6518', label: 'ذهبي داكن' },
  { hex: '#7f1d1d', label: 'عنابي' },
  { hex: '#14532d', label: 'أخضر رسمي' },
  { hex: '#ffffff', label: 'أبيض' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  doc,
  namesText,
  namesCount,
  previewText,
  fonts,
  customFonts,
  fontsLoading,
  settings,
  exportOptions,
  onChangeNamesText,
  onImportNamesFile,
  onUpdateSettings,
  onPickCustomFont,
  onUpdateExportOptions,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const nudgeX = (delta: number) => {
    const next = Math.round(Math.max(0, Math.min(100, settings.xPercent + delta)) * 10) / 10;
    onUpdateSettings({ xPercent: next });
  };

  const nudgeY = (delta: number) => {
    const next = Math.round(Math.max(0, Math.min(100, settings.yPercent + delta)) * 10) / 10;
    onUpdateSettings({ yPercent: next });
  };

  return (
    <aside className="w-[392px] shrink-0 bg-slate-950 border-l border-slate-800/90 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {/* 1. Names List Card */}
        <section className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-3">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-400" />
              <h3 className="text-xs font-semibold text-slate-100">قائمة الأسماء</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                {namesCount} اسم
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onImportNamesFile}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 transition"
                title="استيراد الأسماء من ملف نصي"
              >
                <FileUp className="w-3 h-3" />
                استيراد
              </button>
              {namesText.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeNamesText('')}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                  title="مسح القائمة"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <textarea
            value={namesText}
            onChange={(e) => onChangeNamesText(e.target.value)}
            rows={4}
            dir="auto"
            placeholder={'اكتب أو الصق 50 اسماً أو أكثر هنا (كل اسم في سطر مستقل)...\nمثال:\nأحمد محمد علي\nفاطمة حسن كريم'}
            className="w-full rounded-xl bg-slate-950/90 border border-slate-700/80 focus:border-indigo-500 focus:outline-none p-2 text-xs text-slate-100 placeholder:text-slate-500 leading-relaxed resize-none h-[96px]"
          />
        </section>

        {/* 2. Font & Styling Card */}
        <section className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-3 space-y-2.5">
          <FontPicker
            fonts={fonts}
            customFonts={customFonts}
            value={settings.fontFamily}
            previewText={previewText}
            loading={fontsLoading}
            onChange={(fontFamily) => onUpdateSettings({ fontFamily })}
            onPickCustomFont={onPickCustomFont}
          />

          {/* Font Size Slider + Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-300">حجم الخط</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={8}
                  max={220}
                  value={settings.fontSize}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isNaN(v)) {
                      onUpdateSettings({ fontSize: Math.max(8, Math.min(220, v)) });
                    }
                  }}
                  className="w-15 px-1.5 py-0.5 text-xs text-center font-mono rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-[11px] text-slate-400">pt</span>
              </div>
            </div>
            <input
              type="range"
              min={10}
              max={160}
              step={1}
              value={Math.min(160, settings.fontSize)}
              onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
              className="w-full studio-slider"
              dir="ltr"
            />
          </div>

          {/* Color & Typography Toggles */}
          <div className="flex items-end justify-between gap-2 pt-0.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">لون النص</label>
              <div className="flex items-center gap-1">
                <label className="relative w-6 h-6 rounded-md overflow-hidden border border-slate-600 cursor-pointer shrink-0">
                  <input
                    type="color"
                    value={settings.color}
                    onChange={(e) => onUpdateSettings({ color: e.target.value })}
                    className="absolute inset-0 w-9 h-9 -top-1.5 -left-1.5 cursor-pointer"
                  />
                </label>
                {COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() => onUpdateSettings({ color: sw.hex })}
                    className={`w-4.5 h-4.5 rounded border transition ${
                      settings.color.toLowerCase() === sw.hex
                        ? 'border-indigo-400 scale-110 ring-1 ring-indigo-400'
                        : 'border-slate-600/80 hover:scale-105'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                النمط والمحاذاة
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="عريض (Bold)"
                  onClick={() =>
                    onUpdateSettings({
                      fontWeight: settings.fontWeight === '700' ? '400' : '700',
                    })
                  }
                  className={`p-1.5 rounded-lg border text-xs transition ${
                    settings.fontWeight === '700'
                      ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                      : 'bg-slate-950 border-slate-700/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="مائل (Italic)"
                  onClick={() =>
                    onUpdateSettings({
                      fontStyle: settings.fontStyle === 'italic' ? 'normal' : 'italic',
                    })
                  }
                  className={`p-1.5 rounded-lg border text-xs transition ${
                    settings.fontStyle === 'italic'
                      ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                      : 'bg-slate-950 border-slate-700/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-4 bg-slate-800 mx-0.5" />

                {(
                  [
                    { id: 'right', icon: AlignRight, label: 'محاذاة لليمين' },
                    { id: 'center', icon: AlignCenter, label: 'توسيط النص' },
                    { id: 'left', icon: AlignLeft, label: 'محاذاة لليسار' },
                  ] as const
                ).map(({ id, icon: Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    onClick={() => onUpdateSettings({ align: id })}
                    className={`p-1.5 rounded-lg border transition ${
                      settings.align === id
                        ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                        : 'bg-slate-950 border-slate-700/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Collapsible Extra Text Options */}
          <div className="pt-1 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 py-0.5"
            >
              <span>خيارات نص إضافية (بادئة / احتواء تلقائي)</span>
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">نص قبل الاسم</label>
                    <input
                      type="text"
                      value={settings.prefix}
                      onChange={(e) => onUpdateSettings({ prefix: e.target.value })}
                      placeholder="مثال: السيد / "
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">نص بعد الاسم</label>
                    <input
                      type="text"
                      value={settings.suffix}
                      onChange={(e) => onUpdateSettings({ suffix: e.target.value })}
                      placeholder="مثال: المحترم"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.autoFitWidth}
                    onChange={(e) => onUpdateSettings({ autoFitWidth: e.target.checked })}
                    className="rounded border-slate-600 bg-slate-950 accent-indigo-500"
                  />
                  تصغير الخط تلقائياً للأسماء الطويلة جداً فقط
                </label>
              </div>
            )}
          </div>
        </section>

        {/* 3. Position Sliders Card (Y & Z / Vertical & Horizontal) */}
        <section className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-indigo-400" />
              تحريك النص (Y و Z)
            </h3>
            <button
              type="button"
              onClick={() => onUpdateSettings({ xPercent: 50, yPercent: 50 })}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] text-indigo-300 hover:bg-indigo-500/15 border border-indigo-500/30 transition"
              title="إرجاع النص إلى منتصف الورقة"
            >
              <Crosshair className="w-3 h-3" />
              توسيط الكل
            </button>
          </div>

          {/* Horizontal Slider (Left / Right — Z / X) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono text-[10px] font-bold">
                  Z / X
                </span>
                يمين / يسار (أفقي)
              </label>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgeX(-0.5)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="تحريك لليسار"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={settings.xPercent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isNaN(v)) {
                      onUpdateSettings({
                        xPercent: Math.round(Math.max(0, Math.min(100, v)) * 10) / 10,
                      });
                    }
                  }}
                  className="w-13 px-1 py-0.5 text-xs text-center font-mono rounded bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => nudgeX(0.5)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="تحريك لليمين"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ xPercent: 50 })}
                  className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="توسيط أفقي 50%"
                >
                  وسط
                </button>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={settings.xPercent}
              onChange={(e) => onUpdateSettings({ xPercent: Number(e.target.value) })}
              className="w-full studio-slider"
              dir="ltr"
            />
            <div className="flex justify-between text-[10px] text-slate-500" dir="ltr">
              <span>يسار (0%)</span>
              <span>منتصف (50%)</span>
              <span>يمين (100%)</span>
            </div>
          </div>

          {/* Vertical Slider (Up / Down — Y) */}
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 font-mono text-[10px] font-bold">
                  Y
                </span>
                أعلى / أسفل (عمودي)
              </label>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgeY(-0.5)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="تحريك للأعلى"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={settings.yPercent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isNaN(v)) {
                      onUpdateSettings({
                        yPercent: Math.round(Math.max(0, Math.min(100, v)) * 10) / 10,
                      });
                    }
                  }}
                  className="w-13 px-1 py-0.5 text-xs text-center font-mono rounded bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => nudgeY(0.5)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="تحريك للأسفل"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ yPercent: 50 })}
                  className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="توسيط عمودي 50%"
                >
                  وسط
                </button>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={settings.yPercent}
              onChange={(e) => onUpdateSettings({ yPercent: Number(e.target.value) })}
              className="w-full studio-slider"
              dir="ltr"
            />
            <div className="flex justify-between text-[10px] text-slate-500" dir="ltr">
              <span>أعلى (0%)</span>
              <span>منتصف (50%)</span>
              <span>أسفل (100%)</span>
            </div>
          </div>
        </section>

        {/* 4. Quality & Export Settings Card */}
        <section className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-2.5 py-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>حفظ بالدقة والجودة والأبعاد الأصلية 100% دون أي ضغط أو تغيير في القياس</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              صيغة الملفات داخل الأرشيف المضغوط
            </label>
            <select
              value={exportOptions.format}
              onChange={(e) =>
                onUpdateExportOptions({ format: e.target.value as ExportFormat })
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="original">نفس صيغة وجودة الملف الأصلي (موصى به)</option>
              <option value="png">PNG — صور بدون أي فقدان للجودة (Lossless)</option>
              <option value="jpeg">JPEG — صور بجودة قصوى 100%</option>
              <option value="pdf">PDF — جاهز للطباعة بنفس قياس الأصل</option>
            </select>
          </div>

          {doc?.kind === 'pdf' &&
            (exportOptions.format === 'png' || exportOptions.format === 'jpeg') && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  دقة تحويل الـ PDF إلى صورة
                </label>
                <select
                  value={exportOptions.pdfRasterDpi}
                  onChange={(e) =>
                    onUpdateExportOptions({ pdfRasterDpi: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value={300}>300 DPI — دقة طباعة A4 قياسية (2480×3508)</option>
                  <option value={600}>600 DPI — دقة مطبعية فائقة (4961×7016)</option>
                </select>
              </div>
            )}

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={exportOptions.numberFiles}
              onChange={(e) => onUpdateExportOptions({ numberFiles: e.target.checked })}
              className="rounded border-slate-600 bg-slate-950 accent-indigo-500"
            />
            ترقيم الملفات تسلسلياً (01 - الاسم، 02 - الاسم...)
          </label>
        </section>
      </div>
    </aside>
  );
};
