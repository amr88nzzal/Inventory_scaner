import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface PhotoPreviewItem {
  url: string;
  title?: string;
  barcode?: string;
  subtitle?: string;
  badge?: {
    label: string;
    tone?: "good" | "warn" | "signal";
  };
}

interface PhotoPreviewModalProps {
  items: PhotoPreviewItem[];
  initialIndex?: number;
  onClose: () => void;
}

export default function PhotoPreviewModal({
  items,
  initialIndex = 0,
  onClose,
}: PhotoPreviewModalProps) {
  const safeItems = items.filter((item) => Boolean(item?.url));
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(initialIndex, 0), Math.max(safeItems.length - 1, 0))
  );
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);

  const current = safeItems[index];

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setLoadFailed(false);
  }, [index, current?.url]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && safeItems.length > 1) {
        setIndex((i) => (i + 1) % safeItems.length);
      } else if (e.key === "ArrowRight" && safeItems.length > 1) {
        setIndex((i) => (i - 1 + safeItems.length) % safeItems.length);
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(4, +(z + 0.5).toFixed(2)));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(0.5, +(z - 0.5).toFixed(2)));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, safeItems.length]);

  if (!current) return null;

  function handleDownload() {
    if (!current?.url) return;
    const link = document.createElement("a");
    link.href = current.url;
    const nameBase = (current.barcode || current.title || "photo").replace(/[^\w\u0600-\u06FF-]+/g, "_");
    link.download = `photo-${nameBase}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div
      className="fixed inset-0 bg-ink/85 backdrop-blur-xs z-[120] flex flex-col animate-fade-in"
      dir="rtl"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="bg-ink text-paper border-b border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-sm text-white truncate">
              {current.title || "معاينة الصورة المرفوعة"}
            </h3>
            {current.barcode && (
              <span className="font-mono text-xs bg-white/10 text-white/90 px-2 py-0.5 rounded-sm">
                {current.barcode}
              </span>
            )}
            {current.badge && (
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-sm ${
                  current.badge.tone === "warn"
                    ? "bg-warn text-white"
                    : current.badge.tone === "good"
                    ? "bg-good text-white"
                    : "bg-signal text-white"
                }`}
              >
                {current.badge.label}
              </span>
            )}
            {safeItems.length > 1 && (
              <span className="font-mono text-xs text-white/60 tabular-nums">
                ({index + 1} / {safeItems.length})
              </span>
            )}
          </div>
          {current.subtitle && (
            <p className="text-xs text-white/65 mt-0.5 truncate">{current.subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.5).toFixed(2)))}
            disabled={zoom <= 0.5}
            className="h-9 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            title="تصغير"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <span className="font-mono text-xs text-white/85 px-2 tabular-nums min-w-[52px] text-center">
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(2)))}
            disabled={zoom >= 4}
            className="h-9 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            title="تكبير"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="h-9 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            title="تدوير 90 درجة"
          >
            <RotateCw className="w-4 h-4" />
            <span className="hidden sm:inline">تدوير</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
            }}
            className="h-9 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            title="إعادة الضبط"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">أصلي</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="h-9 px-3 rounded-sm bg-signal hover:bg-signal/85 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="حفظ الصورة"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">حفظ</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-sm bg-white/15 hover:bg-warn text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
            <span>إغلاق</span>
          </button>
        </div>
      </div>

      {/* Main High-Resolution Stage */}
      <div
        className="flex-1 relative overflow-auto flex items-center justify-center p-4 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        {safeItems.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setIndex((i) => (i - 1 + safeItems.length) % safeItems.length)}
              className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-ink/80 hover:bg-signal text-white border border-white/20 flex items-center justify-center cursor-pointer shadow-lg"
              title="الصورة السابقة"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((i) => (i + 1) % safeItems.length)}
              className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-ink/80 hover:bg-signal text-white border border-white/20 flex items-center justify-center cursor-pointer shadow-lg"
              title="الصورة التالية"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </>
        )}

        {loadFailed ? (
          <div className="bg-white/10 border border-white/20 rounded-sm p-8 text-center text-white/80 space-y-2">
            <ImageOff className="w-10 h-10 mx-auto text-white/50" />
            <div className="text-sm font-semibold">تعذر تحميل هذه الصورة</div>
          </div>
        ) : (
          <img
            src={current.url}
            alt={current.title || "معاينة الصورة"}
            referrerPolicy="no-referrer"
            onError={() => setLoadFailed(true)}
            onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transformOrigin: "center center",
            }}
            className="max-h-[76vh] max-w-full w-auto h-auto object-contain rounded-sm shadow-2xl transition-transform duration-150 select-none cursor-zoom-in bg-white/5"
          />
        )}
      </div>

      {/* Bottom Thumbnail Strip when multiple photos */}
      {safeItems.length > 1 && (
        <div
          className="bg-ink/95 border-t border-white/10 px-4 py-2.5 flex items-center gap-2 overflow-x-auto shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {safeItems.map((item, idx) => (
            <button
              key={`${item.url.slice(0, 32)}-${idx}`}
              type="button"
              onClick={() => setIndex(idx)}
              className={`w-14 h-14 rounded-sm overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                idx === index
                  ? "border-signal ring-2 ring-signal/40 opacity-100"
                  : "border-white/20 opacity-60 hover:opacity-100"
              }`}
              title={item.title || `صورة ${idx + 1}`}
            >
              <img
                src={item.url}
                alt={item.title || `صورة ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
