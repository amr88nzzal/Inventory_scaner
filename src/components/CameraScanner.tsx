import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  InvertedLuminanceSource,
  MultiFormatReader,
} from "@zxing/library";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  ImagePlus,
  Plus,
  RefreshCw,
  WifiOff,
  X,
  ZoomIn,
} from "lucide-react";
import { playSuccessBeep, playErrorBeep } from "../lib/audio";
import { api } from "../lib/api";
import { enqueueOfflineScan, lookupCachedBarcode } from "../lib/offlineQueue";

export interface CameraDetectedResult {
  found: boolean;
  name?: string;
  unitSummary?: string;
  offlineQueued?: boolean;
}

interface CameraScannerProps {
  taskId: string;
  activeShelf: string;
  assignedWarehouseName?: string;
  autoSave?: boolean;
  onToggleAutoSave?: (next: boolean) => void;
  onBarcodeDetected?: (barcode: string) => Promise<CameraDetectedResult | void> | CameraDetectedResult | void;
  onScanDone: () => void;
  onUnknownBarcode?: (barcode: string) => void;
  onClose: () => void;
}

interface LastScannedBanner {
  barcode: string;
  name?: string;
  unitSummary?: string;
  status: "SUCCESS" | "FILLED" | "OFFLINE_QUEUED" | "UNKNOWN" | "ERROR";
  time: string;
}

const ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.AZTEC,
  BarcodeFormat.PDF_417,
  BarcodeFormat.RSS_14,
];

const NATIVE_BARCODE_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "itf",
  "codabar",
  "qr_code",
  "data_matrix",
  "aztec",
  "pdf417",
];

function createZxingReader(): MultiFormatReader {
  const hints = new Map<DecodeHintType, any>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

async function createNativeDetector(): Promise<any | null> {
  const DetectorClass = (window as any).BarcodeDetector;
  if (!DetectorClass) return null;
  try {
    let formats = NATIVE_BARCODE_FORMATS;
    if (typeof DetectorClass.getSupportedFormats === "function") {
      const supported: string[] = await DetectorClass.getSupportedFormats();
      const filtered = NATIVE_BARCODE_FORMATS.filter((f) => supported.includes(f));
      if (filtered.length === 0) return null;
      formats = filtered;
    }
    return new DetectorClass({ formats });
  } catch {
    return null;
  }
}

function decodeCanvasWithZxing(
  reader: MultiFormatReader,
  canvas: HTMLCanvasElement,
  tryExtendedPasses: boolean
): string | null {
  const luminance = new HTMLCanvasElementLuminanceSource(canvas);

  try {
    const hybrid = new BinaryBitmap(new HybridBinarizer(luminance));
    const res = reader.decode(hybrid);
    if (res) return res.getText();
  } catch {
    // Not found with HybridBinarizer
  } finally {
    reader.reset();
  }

  if (tryExtendedPasses) {
    try {
      const global = new BinaryBitmap(new GlobalHistogramBinarizer(luminance));
      const res = reader.decode(global);
      if (res) return res.getText();
    } catch {
      // Not found with GlobalHistogramBinarizer
    } finally {
      reader.reset();
    }

    try {
      const inverted = new BinaryBitmap(new HybridBinarizer(new InvertedLuminanceSource(luminance)));
      const res = reader.decode(inverted);
      if (res) return res.getText();
    } catch {
      // Not found with InvertedLuminanceSource
    } finally {
      reader.reset();
    }
  }

  return null;
}

function formatCameraErrorMessage(err: any): string {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "يتطلب البث المباشر للكاميرا فتح النظام عبر رابط آمن (HTTPS). يمكنك استخدام زر «من صورة» لقراءة الباركود فوراً.";
  }
  const name = String(err?.name || "");
  const msg = String(err?.message || "").toLowerCase();
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || msg.includes("permission")) {
    return "تم رفض صلاحية الكاميرا. اسمح بالوصول للكاميرا من إعدادات المتصفح ثم اضغط إعادة المحاولة.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "لم يتم العثور على كاميرا متاحة على هذا الجهاز.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "الكاميرا مشغولة حالياً من تطبيق أو نافذة أخرى. أغلقها ثم أعد المحاولة.";
  }
  if (name === "OverconstrainedError") {
    return "إعدادات الكاميرا المطلوبة غير مدعومة. جرّب تبديل الكاميرا أو القراءة من صورة.";
  }
  return err?.message || "تعذر تشغيل الكاميرا. تحقق من الصلاحيات أو استخدم القراءة من صورة.";
}

export default function CameraScanner({
  taskId,
  activeShelf,
  autoSave = false,
  onToggleAutoSave,
  onBarcodeDetected,
  onScanDone,
  onUnknownBarcode,
  onClose,
}: CameraScannerProps) {
  const [cameraState, setCameraState] = useState<"INITIALIZING" | "SCANNING" | "ERROR">("INITIALIZING");
  const [errorMessage, setErrorMessage] = useState("");
  const [lastScanned, setLastScanned] = useState<LastScannedBanner | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [focusPulse, setFocusPulse] = useState(false);
  const [scanningPhoto, setScanningPhoto] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotatedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zxingReaderRef = useRef<MultiFormatReader | null>(null);
  const nativeDetectorRef = useRef<any | null>(null);
  const isMountedRef = useRef(true);
  const frameCounterRef = useRef(0);
  const lastBarcodeRef = useRef<string>("");
  const lastScanTimeRef = useRef<number>(0);
  const lookupInFlightRef = useRef<boolean>(false);

  const activeShelfRef = useRef(activeShelf);
  activeShelfRef.current = activeShelf;
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  const onBarcodeDetectedRef = useRef(onBarcodeDetected);
  onBarcodeDetectedRef.current = onBarcodeDetected;
  const onScanDoneRef = useRef(onScanDone);
  onScanDoneRef.current = onScanDone;

  const stopCameraResources = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
  }, []);

  const handleBarCodeDetected = useCallback(
    async (decodedText: string) => {
      const cleanText = decodedText.trim();
      if (!cleanText) return;

      const now = Date.now();
      const cooldownMs = autoSaveRef.current ? 1800 : 2800;
      if (cleanText === lastBarcodeRef.current && now - lastScanTimeRef.current < cooldownMs) {
        return;
      }
      if (lookupInFlightRef.current) return;

      lookupInFlightRef.current = true;
      lastBarcodeRef.current = cleanText;
      lastScanTimeRef.current = now;

      const timeLabel = new Date().toLocaleTimeString("ar-SA", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      try {
        // Form-fill mode: populate search box, auto-select unit, and focus quantity
        if (!autoSaveRef.current && onBarcodeDetectedRef.current) {
          const outcome = await onBarcodeDetectedRef.current(cleanText);
          if (!isMountedRef.current) return;

          if (outcome && !outcome.found) {
            playErrorBeep();
            setLastScanned({
              barcode: cleanText,
              name: "باركود غير مسجّل بالنظام",
              status: "UNKNOWN",
              time: timeLabel,
            });
          } else {
            playSuccessBeep();
            setLastScanned({
              barcode: cleanText,
              name: outcome?.name || cleanText,
              unitSummary: outcome?.unitSummary,
              status: "FILLED",
              time: timeLabel,
            });
          }
          return;
        }

        // Instant auto-save (+1) mode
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
              offlineMode = true;
              item = lookupCachedBarcode(cleanText);
            }
          }
        } else {
          item = lookupCachedBarcode(cleanText);
        }

        if (!isMountedRef.current) return;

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
          locationLabel: activeShelfRef.current,
          unitName,
          qtyInUnit: 1,
          qtyPerUnit,
          condition: "NORMAL" as const,
          deviceTimestamp: new Date().toISOString(),
        };

        if (!offlineMode) {
          try {
            await api.recordScan(scanPayload);
            if (!isMountedRef.current) return;
            playSuccessBeep();
            setLastScanned({
              barcode: cleanText,
              name: item.name,
              unitSummary,
              status: "SUCCESS",
              time: timeLabel,
            });
            onScanDoneRef.current();
            return;
          } catch {
            // Fall through to offline queue on transient failure
          }
        }

        enqueueOfflineScan(scanPayload);
        if (!isMountedRef.current) return;
        playSuccessBeep();
        setLastScanned({
          barcode: cleanText,
          name: item.name,
          unitSummary,
          status: "OFFLINE_QUEUED",
          time: timeLabel,
        });
        onScanDoneRef.current();
      } finally {
        lookupInFlightRef.current = false;
      }
    },
    [taskId]
  );

  const scheduleDecodeLoop = useCallback(() => {
    const tick = async () => {
      if (!isMountedRef.current || !streamRef.current) return;
      const video = videoRef.current;

      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        let detected: string | null = null;
        frameCounterRef.current += 1;
        const count = frameCounterRef.current;

        if (nativeDetectorRef.current) {
          try {
            const barcodes = await nativeDetectorRef.current.detect(video);
            if (Array.isArray(barcodes) && barcodes.length > 0) {
              let best = barcodes[0];
              let maxArea = 0;
              for (const b of barcodes) {
                const area = (b.boundingBox?.width || 0) * (b.boundingBox?.height || 0);
                if (area > maxArea) {
                  maxArea = area;
                  best = b;
                }
              }
              if (best?.rawValue) {
                detected = String(best.rawValue);
              }
            }
          } catch {
            // Ignore frame error and fall back to ZXing
          }
        }

        if (!detected && zxingReaderRef.current) {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const useFullFrame = count % 6 === 0;
          const cropW = useFullFrame ? vw : Math.floor(vw * 0.9);
          const cropH = useFullFrame ? vh : Math.floor(vh * 0.52);
          const sx = useFullFrame ? 0 : Math.floor((vw - cropW) / 2);
          const sy = useFullFrame ? 0 : Math.floor((vh - cropH) / 2);

          const scale = cropW > 1280 ? 1280 / cropW : 1;
          const outW = Math.max(320, Math.floor(cropW * scale));
          const outH = Math.max(180, Math.floor(cropH * scale));

          if (!canvasRef.current) {
            canvasRef.current = document.createElement("canvas");
          }
          const canvas = canvasRef.current;
          if (canvas.width !== outW || canvas.height !== outH) {
            canvas.width = outW;
            canvas.height = outH;
          }
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, outW, outH);
            detected = decodeCanvasWithZxing(zxingReaderRef.current, canvas, count % 2 === 0);

            if (!detected && count % 4 === 0) {
              if (!rotatedCanvasRef.current) {
                rotatedCanvasRef.current = document.createElement("canvas");
              }
              const rCanvas = rotatedCanvasRef.current;
              if (rCanvas.width !== outH || rCanvas.height !== outW) {
                rCanvas.width = outH;
                rCanvas.height = outW;
              }
              const rCtx = rCanvas.getContext("2d", { willReadFrequently: true });
              if (rCtx) {
                rCtx.save();
                rCtx.translate(outH / 2, outW / 2);
                rCtx.rotate(Math.PI / 2);
                rCtx.drawImage(canvas, -outW / 2, -outH / 2);
                rCtx.restore();
                detected = decodeCanvasWithZxing(zxingReaderRef.current, rCanvas, false);
              }
            }
          }
        }

        if (detected && isMountedRef.current) {
          void handleBarCodeDetected(detected);
        }
      }

      if (isMountedRef.current && streamRef.current) {
        scanTimerRef.current = window.setTimeout(tick, 90);
      }
    };

    scanTimerRef.current = window.setTimeout(tick, 120);
  }, [handleBarCodeDetected]);

  const startStream = useCallback(
    async (explicitDeviceId?: string) => {
      stopCameraResources();
      setCameraState("INITIALIZING");
      setErrorMessage("");

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraState("ERROR");
        setErrorMessage(formatCameraErrorMessage(new Error("MediaDevices unavailable")));
        return;
      }

      if (!zxingReaderRef.current) {
        zxingReaderRef.current = createZxingReader();
      }
      if (!nativeDetectorRef.current) {
        nativeDetectorRef.current = await createNativeDetector();
      }

      const candidateConstraints: MediaStreamConstraints[] = explicitDeviceId
        ? [
            {
              audio: false,
              video: {
                deviceId: { exact: explicitDeviceId },
                width: { ideal: 1920, min: 640 },
                height: { ideal: 1080, min: 480 },
              },
            },
            {
              audio: false,
              video: { deviceId: { exact: explicitDeviceId } },
            },
          ]
        : [
            {
              audio: false,
              video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1920, min: 640 },
                height: { ideal: 1080, min: 480 },
              },
            },
            {
              audio: false,
              video: { facingMode: "environment" },
            },
            {
              audio: false,
              video: true,
            },
          ];

      let acquiredStream: MediaStream | null = null;
      let lastError: any = null;

      for (const constraints of candidateConstraints) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err: any) {
          lastError = err;
          if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
            break;
          }
        }
      }

      if (!acquiredStream) {
        if (isMountedRef.current) {
          setCameraState("ERROR");
          setErrorMessage(formatCameraErrorMessage(lastError));
        }
        return;
      }

      if (!isMountedRef.current) {
        acquiredStream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = acquiredStream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = acquiredStream;
        try {
          await video.play();
        } catch {
          // Autoplay attribute handles playback
        }
      }

      if (!isMountedRef.current) {
        stopCameraResources();
        return;
      }

      const track = acquiredStream.getVideoTracks()[0];
      if (track) {
        const settings = typeof track.getSettings === "function" ? track.getSettings() : null;
        if (settings?.deviceId) {
          setSelectedCameraId(settings.deviceId);
        }

        const caps = typeof track.getCapabilities === "function" ? (track.getCapabilities() as any) : null;
        if (caps) {
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
            track.applyConstraints({ advanced: [{ focusMode: "continuous" }] } as any).catch(() => {});
          }
          setTorchSupported(Boolean(caps.torch));
          if (caps.zoom && typeof caps.zoom.min === "number" && typeof caps.zoom.max === "number" && caps.zoom.max > caps.zoom.min) {
            setZoomRange({
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: caps.zoom.step || 0.1,
            });
            setZoomValue(settings && typeof (settings as any).zoom === "number" ? (settings as any).zoom : caps.zoom.min);
          }
        }
      }

      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoDevices = allDevices
            .filter((d) => d.kind === "videoinput" && d.deviceId)
            .map((d, idx) => ({
              id: d.deviceId,
              label: d.label || `كاميرا ${idx + 1}`,
            }));
          if (isMountedRef.current && videoDevices.length > 0) {
            setCameras(videoDevices);
          }
        } catch {
          // ignore
        }
      }

      if (isMountedRef.current) {
        setCameraState("SCANNING");
        scheduleDecodeLoop();
      }
    },
    [scheduleDecodeLoop, stopCameraResources]
  );

  useEffect(() => {
    isMountedRef.current = true;
    void startStream();
    return () => {
      isMountedRef.current = false;
      stopCameraResources();
    };
  }, [startStream, stopCameraResources]);

  async function handleToggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as any);
      setTorchOn(next);
    } catch {
      // ignore
    }
  }

  async function handleZoomChange(targetZoom: number) {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !zoomRange) return;
    const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, targetZoom));
    try {
      await track.applyConstraints({ advanced: [{ zoom: clamped }] } as any);
      setZoomValue(clamped);
    } catch {
      // ignore
    }
  }

  function handleTapToRefocus() {
    const track = streamRef.current?.getVideoTracks()[0];
    setFocusPulse(true);
    window.setTimeout(() => setFocusPulse(false), 500);
    if (!track) return;
    const caps = typeof track.getCapabilities === "function" ? (track.getCapabilities() as any) : null;
    if (Array.isArray(caps?.focusMode)) {
      const mode = caps.focusMode.includes("continuous")
        ? "continuous"
        : caps.focusMode.includes("single-shot")
        ? "single-shot"
        : null;
      if (mode) {
        track.applyConstraints({ advanced: [{ focusMode: mode }] } as any).catch(() => {});
      }
    }
  }

  async function handleScanFromPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setScanningPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("تعذر قراءة الصورة"));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("تعذر تحميل الصورة"));
        el.src = dataUrl;
      });

      const maxDim = 1600;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));

      const photoCanvas = document.createElement("canvas");
      photoCanvas.width = w;
      photoCanvas.height = h;
      const pCtx = photoCanvas.getContext("2d", { willReadFrequently: true });
      if (!pCtx) throw new Error("تعذر تجهيز لوحة الفحص");
      pCtx.drawImage(img, 0, 0, w, h);

      let found: string | null = null;

      if (!nativeDetectorRef.current) {
        nativeDetectorRef.current = await createNativeDetector();
      }
      if (nativeDetectorRef.current) {
        try {
          const hits = await nativeDetectorRef.current.detect(photoCanvas);
          if (hits?.[0]?.rawValue) found = String(hits[0].rawValue);
        } catch {
          // fallback to ZXing
        }
      }

      if (!found) {
        if (!zxingReaderRef.current) zxingReaderRef.current = createZxingReader();
        found = decodeCanvasWithZxing(zxingReaderRef.current, photoCanvas, true);
      }

      if (!found) {
        const rotCanvas = document.createElement("canvas");
        rotCanvas.width = h;
        rotCanvas.height = w;
        const rCtx = rotCanvas.getContext("2d", { willReadFrequently: true });
        if (rCtx) {
          rCtx.translate(h / 2, w / 2);
          rCtx.rotate(Math.PI / 2);
          rCtx.drawImage(photoCanvas, -w / 2, -h / 2);
          if (!zxingReaderRef.current) zxingReaderRef.current = createZxingReader();
          found = decodeCanvasWithZxing(zxingReaderRef.current, rotCanvas, true);
        }
      }

      if (found) {
        lastBarcodeRef.current = "";
        await handleBarCodeDetected(found);
      } else {
        playErrorBeep();
        setLastScanned({
          barcode: "—",
          name: "لم يتم العثور على باركود واضح في الصورة",
          status: "ERROR",
          time: new Date().toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" }),
        });
      }
    } catch (err: any) {
      playErrorBeep();
      setLastScanned({
        barcode: "—",
        name: err?.message || "تعذر تحليل صورة الباركود",
        status: "ERROR",
        time: new Date().toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" }),
      });
    } finally {
      setScanningPhoto(false);
    }
  }

  return (
    <div
      className="rounded-sm border border-graphite/25 bg-ink overflow-hidden shadow-sm text-right animate-fade-in"
      dir="rtl"
    >
      {/* Compact Header Strip */}
      <div className="px-3 py-1.5 bg-ink border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-paper">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 font-bold text-paper shrink-0">
            <Camera className="w-3.5 h-3.5 text-signal" />
            <span>ماسح الكاميرا المدمج</span>
          </div>

          {onToggleAutoSave && (
            <label className="inline-flex items-center gap-1.5 text-[11px] bg-white/10 hover:bg-white/15 px-2 py-0.5 rounded-sm cursor-pointer select-none border border-white/15">
              <input
                type="checkbox"
                checked={autoSave}
                onChange={(e) => onToggleAutoSave(e.target.checked)}
                className="accent-signal cursor-pointer"
              />
              <span>حفظ فوري (+1)</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {cameraState === "SCANNING" && torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`px-2 py-1 rounded-sm text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                torchOn
                  ? "bg-signal text-paper border-signal"
                  : "bg-white/10 text-white border-white/20 hover:bg-white/20"
              }`}
              title="تشغيل/إطفاء الفلاش"
            >
              <Flashlight className="w-3 h-3" />
              <span className="hidden sm:inline">{torchOn ? "إطفاء" : "فلاش"}</span>
            </button>
          )}

          {cameraState === "SCANNING" && zoomRange && (
            <div className="hidden sm:flex items-center gap-0.5 bg-white/10 border border-white/20 rounded-sm px-1.5 py-0.5 text-[10px]">
              <ZoomIn className="w-3 h-3 text-signal ml-0.5" />
              {[1, 1.5, 2]
                .filter((z) => z >= zoomRange.min && z <= zoomRange.max)
                .map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => void handleZoomChange(z)}
                    className={`px-1.5 py-0.2 rounded-xs font-mono cursor-pointer ${
                      Math.abs(zoomValue - z) < 0.15 ? "bg-signal text-paper font-bold" : "text-white/80 hover:bg-white/15"
                    }`}
                  >
                    {z}x
                  </button>
                ))}
            </div>
          )}

          <label className="bg-white/10 hover:bg-signal text-paper px-2 py-1 rounded-sm text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border border-white/20 transition-colors">
            <ImagePlus className="w-3 h-3" />
            <span>{scanningPhoto ? "فحص..." : "من صورة"}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleScanFromPhotoFile}
              disabled={scanningPhoto}
            />
          </label>

          {cameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedCameraId(nextId);
                void startStream(nextId);
              }}
              className="bg-white/10 border border-white/20 text-white rounded-sm px-1.5 py-1 text-[11px] focus:outline-none cursor-pointer max-w-[125px]"
              aria-label="اختيار الكاميرا"
            >
              {cameras.map((c) => (
                <option key={c.id} value={c.id} className="bg-ink text-paper">
                  {c.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onClose}
            className="bg-warn/80 hover:bg-warn text-paper font-semibold px-2 py-1 rounded-sm text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
          >
            <X className="w-3 h-3" />
            <span>إغلاق</span>
          </button>
        </div>
      </div>

      {/* Compact Inline Viewfinder Box (Does NOT cover the whole screen) */}
      <div className="relative h-44 sm:h-52 w-full bg-black overflow-hidden flex items-center justify-center">
        {cameraState === "INITIALIZING" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink/85 text-paper z-10 space-y-2">
            <div className="w-6 h-6 border-3 border-signal border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold">جارٍ تشغيل الكاميرا...</p>
          </div>
        )}

        {cameraState === "ERROR" && (
          <div className="p-4 text-center text-paper max-w-md space-y-2 z-10">
            <div className="flex items-center justify-center gap-1.5 text-warn font-bold text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>تعذر تشغيل البث المباشر للكاميرا</span>
            </div>
            <p className="text-[11px] text-white/80 leading-relaxed">{errorMessage}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void startStream(selectedCameraId || undefined)}
                className="bg-white/15 hover:bg-white/25 text-paper font-semibold px-3 py-1 rounded-sm text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>إعادة المحاولة</span>
              </button>
              <label className="bg-signal hover:bg-white hover:text-ink text-paper font-semibold px-3 py-1 rounded-sm text-xs transition-colors cursor-pointer inline-flex items-center gap-1">
                <ImagePlus className="w-3 h-3" />
                <span>{scanningPhoto ? "جارٍ القراءة..." : "قراءة من صورة"}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleScanFromPhotoFile}
                  disabled={scanningPhoto}
                />
              </label>
            </div>
          </div>
        )}

        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          onClick={handleTapToRefocus}
          className={`w-full h-full object-cover cursor-pointer ${cameraState === "ERROR" ? "hidden" : "block"}`}
        />

        {cameraState === "SCANNING" && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div
              className={`w-[78%] max-w-xs h-24 sm:h-28 border-2 rounded-sm relative transition-transform duration-150 ${
                focusPulse ? "scale-95 border-white" : "border-signal/85"
              }`}
            >
              <div className="absolute top-0 right-0 w-4 h-4 border-t-3 border-r-3 border-signal -mt-1 -mr-1" />
              <div className="absolute top-0 left-0 w-4 h-4 border-t-3 border-l-3 border-signal -mt-1 -ml-1" />
              <div className="absolute bottom-0 right-0 w-4 h-4 border-b-3 border-r-3 border-signal -mb-1 -mr-1" />
              <div className="absolute bottom-0 left-0 w-4 h-4 border-b-3 border-l-3 border-signal -mb-1 -ml-1" />
              <div className="w-full h-0.5 bg-signal/90 absolute top-1/2 -translate-y-1/2" />
            </div>
          </div>
        )}

        {/* Compact Status Toast Overlay inside Viewfinder */}
        {lastScanned && (
          <div
            className={`absolute top-2 left-2 right-2 px-2.5 py-1.5 rounded-sm shadow-lg border backdrop-blur-sm z-20 flex items-center justify-between gap-2 text-xs ${
              lastScanned.status === "SUCCESS" || lastScanned.status === "FILLED"
                ? "bg-good/95 text-white border-good"
                : lastScanned.status === "OFFLINE_QUEUED"
                ? "bg-signal/95 text-white border-signal"
                : "bg-warn/95 text-white border-warn"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {lastScanned.status === "SUCCESS" || lastScanned.status === "FILLED" ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : lastScanned.status === "OFFLINE_QUEUED" ? (
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="font-bold truncate">{lastScanned.name}</span>
              {lastScanned.unitSummary && (
                <span className="bg-black/20 px-1.5 py-0.2 rounded-xs font-mono text-[10px] shrink-0">
                  {lastScanned.unitSummary}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {lastScanned.status === "UNKNOWN" && onUnknownBarcode && (
                <button
                  type="button"
                  onClick={() => onUnknownBarcode(lastScanned.barcode)}
                  className="bg-ink hover:bg-white hover:text-ink text-paper px-2 py-0.5 rounded-xs text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>إضافة المادة</span>
                </button>
              )}
              <span className="font-mono text-[10px] bg-black/25 px-1.5 py-0.5 rounded-xs tabular-nums">
                {lastScanned.time}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Compact Guidance Footer */}
      <div className="px-3 py-1 bg-ink/95 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
        <span>
          {autoSave
            ? "وضع الحفظ الفوري: كل مسح يُسجل +1 مباشرة بوحدة الباركود."
            : "وجّه الباركود داخل الإطار — يتم تعبئة المادة والوحدة والتركيز على الكمية (تقبل مثل 6*24)."}
        </span>
        <span className="text-white/50 hidden sm:inline">انقر الفيديو لإعادة التركيز</span>
      </div>
    </div>
  );
}
