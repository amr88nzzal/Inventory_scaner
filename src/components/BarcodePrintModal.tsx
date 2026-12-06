import React, { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { Printer, X } from "lucide-react";

export interface BarcodeLabelItem {
  code: string;
  title: string;
  subtitle?: string;
  price?: number | string | null;
}

interface BarcodePrintModalProps {
  title: string;
  labels: BarcodeLabelItem[];
  onClose: () => void;
}

function SvgBarcode({ code }: { code: string }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !code) return;
    const clean = code.trim();
    const isEan13 = /^\d{13}$/.test(clean);
    const isEan8 = /^\d{8}$/.test(clean);

    try {
      JsBarcode(svg, clean, {
        format: isEan13 ? "EAN13" : isEan8 ? "EAN8" : "CODE128",
        lineColor: "#121214",
        width: 1.8,
        height: 46,
        displayValue: true,
        fontSize: 12,
        font: "IBM Plex Mono, monospace",
        margin: 4,
      });
    } catch {
      try {
        JsBarcode(svg, clean, {
          format: "CODE128",
          lineColor: "#121214",
          width: 1.6,
          height: 46,
          displayValue: true,
          fontSize: 11,
          margin: 4,
        });
      } catch {
        // fallback if non-ASCII chars prevent 1D barcode encoding
      }
    }
  }, [code]);

  const isAsciiEncodable = /^[\x20-\x7E]+$/.test(code.trim());
  if (!isAsciiEncodable) {
    return (
      <div className="py-2 px-3 border border-dashed border-graphite/30 rounded-xs text-center font-mono text-xs text-ink">
        {code}
      </div>
    );
  }

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto" />;
}

export default function BarcodePrintModal({ title, labels, onClose }: BarcodePrintModalProps) {
  return (
    <div
      className="fixed inset-0 z-[100] bg-ink/75 backdrop-blur-xs flex items-center justify-center p-3 text-right"
      dir="rtl"
    >
      <div className="bg-white rounded-sm border border-graphite/20 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-graphite/15 flex items-center justify-between gap-3 bg-canvas no-print">
          <div>
            <h3 className="font-display font-bold text-base text-ink">{title}</h3>
            <p className="text-xs text-graphite/65 mt-0.5">
              عدد الملصقات الجاهزة للطباعة: <span className="font-mono font-bold text-ink">{labels.length}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-ink hover:bg-signal text-paper px-4 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة الملصقات</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="border border-graphite/20 bg-white hover:border-ink text-ink p-2 rounded-sm transition-colors cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {labels.map((item, idx) => (
              <div
                key={`${item.code}-${idx}`}
                className="border border-graphite/30 rounded-sm p-3 flex flex-col items-center justify-between gap-2 bg-white break-inside-avoid text-center"
              >
                <div className="w-full">
                  <div className="font-bold text-xs text-ink line-clamp-2 leading-snug">{item.title}</div>
                  {item.subtitle && (
                    <div className="text-[11px] text-graphite/65 mt-0.5 truncate">{item.subtitle}</div>
                  )}
                </div>

                <SvgBarcode code={item.code} />

                {item.price !== null && item.price !== undefined && item.price !== "" && (
                  <div className="text-xs font-mono font-bold text-signal tabular-nums">
                    السعر: {Number(item.price).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
