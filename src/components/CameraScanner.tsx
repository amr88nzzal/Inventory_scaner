import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { AlertTriangle, Camera, CheckCircle2, Plus, WifiOff, X } from "lucide-react";
import { playSuccessBeep, playErrorBeep } from "../lib/audio";
import { api } from "../lib/api";
import { enqueueOfflineScan, lookupCachedBarcode } from "../lib/offlineQueue";

interface CameraScannerProps {
  taskId: string;
  activeShelf: string;
  assignedWarehouseName: string;
  onScanDone: () => void;
  onUnknownBarcode?: (barcode: string) => void;
  onClose: () => void;
}

interface LastScannedBanner {
  barcode: string;
  name?: string;
  unitSummary?: string;
  status: "SUCCESS" | "OFFLINE_QUEUED" | "UNKNOWN" | "ERROR";
  time: string;
}

export default function CameraScanner({
  taskId,
  activeShelf,
  assignedWarehouseName,
  onScanDone,
  onUnknownBarcode,
  onClose,
}: CameraScannerProps) {
  const [cameraState, setCameraState] = useState<"INITIALIZING" | "SCANNING" | "ERROR">("INITIALIZING");
  const [errorMessage, setErrorMessage] = useState("");
  const [lastScanned, setLastScanned] = useState<LastScannedBanner | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");

  const html5QrcodeRef = useRef<Html5Qrcode | null>(null);
  const lastBarcodeRef = useRef<string>("");
  const lastScanTimeRef = useRef<number>(0);

  useEffect(() => {
    let isMounted = true;
    const scannerId = "continuous-camera-reader";

    async function initCamera() {
      try {
        setCameraState("INITIALIZING");
        setErrorMessage("");

        const devices = await Html5Qrcode.getCameras().catch(() => []);
        if (devices && devices.length > 0) {
          setCameras(devices);
          const backCam = devices.find(
            (d) => d.label.toLowerCase().includes("back") || d.label.toLowerCase().includes("environment")
          );
          setSelectedCameraId(backCam ? backCam.id : devices[0].id);
        }

        const qrCodeInstance = new Html5Qrcode(scannerId);
        html5QrcodeRef.current = qrCodeInstance;

        const config = {
          fps: 15,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            return {
              width: Math.min(Math.floor(viewfinderWidth * 0.85), 320),
              height: Math.min(Math.floor(viewfinderHeight * 0.45), 180),
            };
          },
          aspectRatio: 1.777778,
        };

        const cameraConfig =
          devices && devices.length > 0 ? { deviceId: { exact: devices[0].id } } : { facingMode: "environment" };

        await qrCodeInstance.start(cameraConfig, config, handleBarCodeDetected, () => {});

        if (isMounted) {
          setCameraState("SCANNING");
        }
      } catch (err: any) {
        console.error("Failed to start primary camera, trying fallback facingMode:", err);
        try {
          if (html5QrcodeRef.current) {
            await html5QrcodeRef.current.start(
              { facingMode: "environment" },
              { fps: 12, qrbox: { width: 280, height: 150 } },
              handleBarCodeDetected,
              () => {}
            );
            if (isMounted) setCameraState("SCANNING");
            return;
          }
        } catch (fallbackErr: any) {
          console.error("Camera fallback failed:", fallbackErr);
          if (isMounted) {
            setCameraState("ERROR");
            setErrorMessage(
              fallbackErr?.message ||
                err?.message ||
                "لم نتمكن من الوصول لكاميرا الهاتف. يرجى السماح لصلاحية الكاميرا بالمتصفح."
            );
          }
        }
      }
    }

    initCamera();

    return () => {
      isMounted = false;
      if (html5QrcodeRef.current) {
        if (html5QrcodeRef.current.isScanning) {
          html5QrcodeRef.current
            .stop()
            .then(() => {
              html5QrcodeRef.current?.clear();
            })
            .catch(() => {});
        }
      }
    };
  }, []);

  async function handleSwitchCamera(cameraId: string) {
    if (!html5QrcodeRef.current) return;
    try {
      if (html5QrcodeRef.current.isScanning) {
        await html5QrcodeRef.current.stop();
      }
      setSelectedCameraId(cameraId);
      await html5QrcodeRef.current.start(
        { deviceId: { exact: cameraId } },
        { fps: 15, qrbox: { width: 280, height: 150 } },
        handleBarCodeDetected,
        () => {}
      );
      setCameraState("SCANNING");
    } catch (err: any) {
      console.error("Camera switch error:", err);
    }
  }

  async function handleBarCodeDetected(decodedText: string) {
    const cleanText = decodedText.trim();
    if (!cleanText) return;

    const now = Date.now();
    if (cleanText === lastBarcodeRef.current && now - lastScanTimeRef.current < 1800) {
      return;
    }

    lastBarcodeRef.current = cleanText;
    lastScanTimeRef.current = now;

    const timeLabel = new Date().toLocaleTimeString("ar-SA", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    let item: any = null;
    let offlineMode = typeof navigator !== "undefined" && !navigator.onLine;

    if (!offlineMode) {
      try {
        item = await api.getBarcodeItem(cleanText);
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("not found") || msg.includes("404")) {
          item = null;
        } else {
          // Network or server outage -> check offline cached catalog
          offlineMode = true;
          item = lookupCachedBarcode(cleanText);
        }
      }
    } else {
      item = lookupCachedBarcode(cleanText);
    }

    if (!item) {
      playErrorBeep();
      setLastScanned({
        barcode: cleanText,
        name: "مادة غير مسجّلة بالنظام",
        status: "UNKNOWN",
        time: timeLabel,
      });
      return;
    }

    const chosenUnit =
      item.matchedUnit ||
      item.units?.find((u: any) => u.isBase) ||
      item.units?.[0] || { unitName: "قطعة", qtyPerUnit: 1 };

    const unitName = chosenUnit.unitName || "قطعة";
    const qtyPerUnit = Number(chosenUnit.qtyPerUnit) || 1;
    const unitSummary = qtyPerUnit > 1 ? `+1 ${unitName} (${qtyPerUnit})` : `+1 ${unitName}`;

    const scanPayload = {
      taskId,
      itemId: item.id,
      itemName: item.name,
      barcodeScanned: cleanText,
      locationLabel: activeShelf,
      unitName,
      qtyInUnit: 1,
      qtyPerUnit,
      condition: "NORMAL" as const,
      deviceTimestamp: new Date().toISOString(),
    };

    if (!offlineMode) {
      try {
        await api.recordScan(scanPayload);
        playSuccessBeep();
        setLastScanned({
          barcode: cleanText,
          name: item.name,
          unitSummary,
          status: "SUCCESS",
          time: timeLabel,
        });
        onScanDone();
        return;
      } catch {
        // Fall through to offline queue on transient failure
      }
    }

    enqueueOfflineScan(scanPayload);
    playSuccessBeep();
    setLastScanned({
      barcode: cleanText,
      name: item.name,
      unitSummary,
      status: "OFFLINE_QUEUED",
      time: timeLabel,
    });
    onScanDone();
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-ink/95 backdrop-blur-md flex flex-col justify-between p-2 sm:p-4 text-right overflow-hidden"
      dir="rtl"
    >
      <div className="bg-ink border-b border-white/10 p-3 rounded-t-sm flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <Camera className="w-4 h-4 text-signal shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-paper">الجرد المستمر بالكاميرا</h3>
            <div className="text-[11px] text-white/65">
              الموقع: <span className="text-signal font-semibold">{activeShelf}</span> · {assignedWarehouseName}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="bg-white/10 hover:bg-warn text-paper font-semibold px-3 py-1.5 rounded-sm text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          <span>إغلاق الكاميرا</span>
        </button>
      </div>

      <div className="flex-1 relative flex flex-col items-center justify-center my-2 bg-black rounded-sm overflow-hidden border border-white/10">
        {cameraState === "INITIALIZING" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink/85 text-paper z-10 space-y-3">
            <div className="w-8 h-8 border-4 border-signal border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold">جارٍ فتح كاميرا الهاتف...</p>
          </div>
        )}

        {cameraState === "ERROR" && (
          <div className="p-6 text-center text-paper max-w-sm space-y-3 z-10">
            <AlertTriangle className="w-8 h-8 text-warn mx-auto" />
            <h4 className="font-bold text-sm text-warn">تعذر تشغيل الكاميرا</h4>
            <p className="text-xs text-white/80 leading-relaxed">{errorMessage}</p>
            <button
              type="button"
              onClick={onClose}
              className="bg-signal text-paper font-semibold px-4 py-2 rounded-sm text-xs hover:bg-white hover:text-ink transition-colors cursor-pointer mt-2"
            >
              إغلاق واستخدام قارئ الباركود اليدوي
            </button>
          </div>
        )}

        <div id="continuous-camera-reader" className="w-full h-full max-h-[60vh] object-cover" />

        {lastScanned && (
          <div
            className={`absolute top-3 left-3 right-3 p-3 rounded-sm shadow-2xl border backdrop-blur-md transition-opacity duration-200 z-20 ${
              lastScanned.status === "SUCCESS"
                ? "bg-good/95 text-white border-good"
                : lastScanned.status === "OFFLINE_QUEUED"
                ? "bg-signal/95 text-white border-signal"
                : "bg-warn/95 text-white border-warn"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex items-center gap-2 min-w-0">
                {lastScanned.status === "SUCCESS" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : lastScanned.status === "OFFLINE_QUEUED" ? (
                  <WifiOff className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{lastScanned.name}</div>
                  <div className="font-mono text-[11px] opacity-90">الباركود: {lastScanned.barcode}</div>
                </div>
              </div>
              <div className="text-left shrink-0">
                <span className="bg-black/25 px-2 py-0.5 rounded-sm text-[10px] font-mono block tabular-nums">
                  {lastScanned.time}
                </span>
                {(lastScanned.status === "SUCCESS" || lastScanned.status === "OFFLINE_QUEUED") && (
                  <span className="text-[11px] font-bold text-white block mt-0.5">
                    {lastScanned.unitSummary}
                    {lastScanned.status === "OFFLINE_QUEUED" ? " (محفوظ محلياً)" : ""}
                  </span>
                )}
              </div>
            </div>

            {lastScanned.status === "UNKNOWN" && onUnknownBarcode && (
              <div className="mt-2 pt-2 border-t border-white/25 flex items-center justify-between gap-2">
                <span className="text-[11px] text-white/90">يمكنك تسجيل هذه المادة مع صورتها وسعرها الآن:</span>
                <button
                  type="button"
                  onClick={() => onUnknownBarcode(lastScanned.barcode)}
                  className="bg-ink hover:bg-white hover:text-ink text-paper px-3 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة مادة غير موجودة</span>
                </button>
              </div>
            )}
          </div>
        )}

        {cameraState === "SCANNING" && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-64 h-36 border-2 border-signal/80 rounded-sm relative">
              <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-signal -mt-1 -mr-1" />
              <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-signal -mt-1 -ml-1" />
              <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-signal -mb-1 -mr-1" />
              <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-signal -mb-1 -ml-1" />
              <div className="w-full h-0.5 bg-signal absolute top-1/2 -translate-y-1/2" />
            </div>
          </div>
        )}
      </div>

      <div className="bg-ink border-t border-white/10 p-3 rounded-b-sm flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="text-[11px] text-white/75">
          <span className="font-semibold text-white">طريقة العمل:</span> يدعم باركود القطعة وباركود التعبئة (كرتونة/صندوق) والحفظ التلقائي عند انقطاع الشبكة.
        </div>

        {cameras.length > 1 && (
          <div className="flex items-center gap-1.5 text-xs text-white">
            <span>الكاميرا:</span>
            <select
              value={selectedCameraId}
              onChange={(e) => handleSwitchCamera(e.target.value)}
              className="bg-white/10 border border-white/20 text-white rounded-sm px-2 py-1 text-xs focus:outline-none cursor-pointer"
            >
              {cameras.map((c, idx) => (
                <option key={c.id} value={c.id} className="bg-ink text-paper">
                  {c.label || `كاميرا ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}
