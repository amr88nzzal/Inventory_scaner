import React, { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? "h-9 px-2.5 rounded-sm bg-signal hover:bg-white hover:text-ink text-paper text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            : "w-full flex items-center justify-center gap-2 rounded-sm bg-signal hover:bg-white hover:text-ink px-3 py-2 text-xs font-semibold text-paper transition-colors cursor-pointer"
        }
        title="تثبيت التطبيق على الجهاز للعمل السريع"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? "تثبيت" : "تثبيت التطبيق على الجهاز"}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? "h-9 px-2.5 rounded-sm bg-white/10 hover:bg-signal text-paper text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              : "w-full flex items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 hover:bg-white/15 px-3 py-2 text-xs font-semibold text-paper transition-colors cursor-pointer"
          }
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? "تثبيت iOS" : "تثبيت على iPhone / iPad"}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-ink/75 backdrop-blur-xs p-4 text-right" dir="rtl">
            <div className="w-full max-w-sm rounded-sm bg-white border border-graphite/20 p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-graphite/10 pb-2.5">
                <h3 className="font-display text-base font-bold text-ink">تثبيت التطبيق على iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="text-graphite/50 hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-graphite/80 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح Safari.
                </li>
                <li>
                  مرّر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </li>
                <li>
                  اضغط <strong>إضافة</strong> لتشغيل نظام الجرد كتطبيق مستقل.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-sm bg-ink py-2 text-xs font-semibold text-paper hover:bg-signal transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
