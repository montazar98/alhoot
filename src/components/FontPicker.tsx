import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ChevronDown, Search, Upload, Check, Type } from 'lucide-react';

interface FontPickerProps {
  fonts: string[];
  customFonts: string[];
  value: string;
  previewText: string;
  loading: boolean;
  onChange: (fontFamily: string) => void;
  onPickCustomFont: () => void;
}

export const FontPicker: React.FC<FontPickerProps> = ({
  fonts,
  customFonts,
  value,
  previewText,
  loading,
  onChange,
  onPickCustomFont,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(90);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sampleText = (previewText || 'كتاب شكر وتقدير').slice(0, 26);

  const allFonts = useMemo(() => {
    const merged = [...customFonts, ...fonts];
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const f of merged) {
      if (!seen.has(f)) {
        seen.add(f);
        unique.push(f);
      }
    }
    return unique;
  }, [fonts, customFonts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFonts;
    return allFonts.filter((f) => f.toLowerCase().includes(q));
  }, [allFonts, query]);

  useEffect(() => {
    if (open) {
      setVisibleLimit(90);
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length === 0) return;
      const curIdx = filtered.indexOf(value);
      let nextIdx = 0;
      if (e.key === 'ArrowDown') {
        nextIdx = curIdx < 0 ? 0 : Math.min(filtered.length - 1, curIdx + 1);
      } else {
        nextIdx = curIdx <= 0 ? 0 : curIdx - 1;
      }
      if (nextIdx >= visibleLimit) setVisibleLimit(nextIdx + 40);
      onChange(filtered[nextIdx]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setOpen(false);
    }
  };

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      if (visibleLimit < filtered.length) {
        setVisibleLimit((prev) => Math.min(filtered.length, prev + 90));
      }
    }
  };

  const visibleFonts = filtered.slice(0, visibleLimit);

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
          <Type className="w-3.5 h-3.5 text-indigo-400" />
          نوع الخط
        </label>
        <span className="text-[11px] text-slate-400">
          {loading ? 'جاري تحميل الخطوط...' : `${allFonts.length} خط متوفر`}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 hover:border-indigo-500/70 focus:outline-none focus:border-indigo-500 transition text-right"
      >
        <div className="min-w-0 flex-1">
          <div
            className="text-sm text-slate-100 truncate"
            style={{ fontFamily: `"${value}", sans-serif` }}
          >
            {value || 'اختر خطاً'}
          </div>
          <div
            className="text-xs text-slate-400 truncate mt-0.5"
            style={{ fontFamily: `"${value}", sans-serif` }}
          >
            {sampleText}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180 text-indigo-400' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl shadow-black/60 overflow-hidden">
          <div className="p-2 border-b border-slate-800 bg-slate-900/95">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleLimit(90);
                }}
                placeholder="ابحث باسم الخط (استخدم الأسهم للمعاينة المباشرة)..."
                className="w-full pr-8 pl-3 py-1.5 text-xs rounded-lg bg-slate-950 border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div
            ref={listRef}
            onScroll={handleListScroll}
            className="max-h-64 overflow-y-auto divide-y divide-slate-800/50"
          >
            {visibleFonts.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500">
                لا توجد خطوط مطابقة للبحث
              </div>
            ) : (
              visibleFonts.map((font) => {
                const isSelected = font === value;
                const isCustom = customFonts.includes(font);
                return (
                  <button
                    key={font}
                    type="button"
                    onClick={() => {
                      onChange(font);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-indigo-600/20 text-indigo-200'
                        : 'hover:bg-slate-800/80 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium truncate" dir="ltr">
                          {font}
                        </span>
                        {isCustom && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                            مضاف
                          </span>
                        )}
                      </div>
                      <div
                        className="text-sm text-slate-300 truncate mt-0.5"
                        style={{ fontFamily: `"${font}", sans-serif` }}
                      >
                        {sampleText}
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2 border-t border-slate-800 bg-slate-950/70">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onPickCustomFont();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium text-indigo-300 hover:text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              إضافة خط من ملف (.ttf / .otf / .woff2)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
