import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Image as ImageIcon, RefreshCw, X, ZoomIn } from "lucide-react";
import { api } from "../lib/api";
import PhotoPreviewModal, { PhotoPreviewItem } from "../components/PhotoPreviewModal";

export default function PendingItems() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowStates, setRowStates] = useState<Record<string, any>>({});
  const [photoPreview, setPhotoPreview] = useState<{ items: PhotoPreviewItem[]; initialIndex: number } | null>(null);
  const [itemToReject, setItemToReject] = useState<any | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const pendingList = await api.listPendingItems();
      const validList = Array.isArray(pendingList) ? pendingList : [];
      setItems(validList);

      const initialStates: Record<string, any> = {};
      validList.forEach((p: any) => {
        initialStates[p.id] = {
          barcode: p.barcode || "",
          name: p.name || "",
          supplier: p.supplier || "",
          category: p.category || "",
          accountNo: p.accountNo || "",
          unitName: p.unitName || "قطعة",
          quantity: p.quantity || 1,
          systemQty: 0,
          price: p.price ? Number(p.price) : "",
          photoProductUrl: p.photoProductUrl || p.photoBarcodeUrl || "",
        };
      });
      setRowStates(initialStates);
    } catch (err: any) {
      setItems([]);
      setStatusMessage({ type: "error", text: "فشل تحميل المواد قيد المراجعة: " + (err.message || "") });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function handleFieldChange(id: string, field: string, value: any) {
    setRowStates((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [field]: value,
      },
    }));
  }

  async function handleApprove(id: string) {
    setBusyId(id);
    setStatusMessage(null);
    const row = rowStates[id] || {};
    try {
      await api.approvePendingItem(id, {
        barcode: row.barcode,
        name: row.name,
        supplier: row.supplier,
        category: row.category,
        accountNo: row.accountNo,
        unitName: row.unitName,
        systemQty: Number(row.systemQty || 0),
        quantity: Number(row.quantity || 1),
        price: row.price ? Number(row.price) : undefined,
        photoProductUrl: row.photoProductUrl,
      });

      setStatusMessage({
        type: "success",
        text: `تم اعتماد المادة (${row.name || row.barcode}) ونقلها إلى سجل الأصناف بنجاح.`,
      });
      load();
    } catch (err: any) {
      setStatusMessage({ type: "error", text: "فشل الاعتماد: " + (err.message || "") });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectConfirm() {
    if (!itemToReject) return;
    const id = itemToReject.id;
    setBusyId(id);
    setStatusMessage(null);
    try {
      await api.rejectPendingItem(id);
      setItemToReject(null);
      setStatusMessage({ type: "success", text: "تم رفض المادة وحذفها من قائمة الانتظار." });
      load();
    } catch (err: any) {
      setStatusMessage({ type: "error", text: "فشل الرفض: " + (err.message || "") });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6 text-right" dir="rtl">
      <div className="bg-white border border-graphite/15 p-5 rounded-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-ink">مواد قيد المراجعة والاعتماد</h1>
            <span className="text-xs font-mono font-semibold text-graphite/70 tabular-nums">
              · {items.length} صنف معلق
            </span>
          </div>
          <p className="text-xs sm:text-sm text-graphite/65 mt-1">
            الأصناف التي مسحها الموظفون ولم تكن مسجلة بقاعدة البيانات. راجع الحقول وحدد الرصيد الدفتري ثم اعتمدها أو ارفضها.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="bg-white hover:bg-graphite/5 text-ink border border-graphite/25 px-4 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{loading ? "جارٍ التحديث..." : "تحديث القائمة"}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`p-3 rounded-sm text-xs font-semibold flex items-center justify-between border ${
            statusMessage.type === "success"
              ? "bg-good/10 text-good border-good/25"
              : "bg-warn/10 text-warn border-warn/25"
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-graphite/60 hover:text-ink font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white border border-graphite/15 rounded-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-graphite/5 text-ink text-xs font-semibold border-b border-graphite/15">
                <th className="p-2.5 text-center w-12">#</th>
                <th className="p-2.5 w-20 text-center">الصورة</th>
                <th className="p-2.5 min-w-[140px]">رقم الباركود *</th>
                <th className="p-2.5 min-w-[170px]">اسم المادة *</th>
                <th className="p-2.5 min-w-[120px]">المورد</th>
                <th className="p-2.5 min-w-[120px]">المجموعة</th>
                <th className="p-2.5 min-w-[110px]">الرقم المحاسبي</th>
                <th className="p-2.5 w-24">الوحدة</th>
                <th className="p-2.5 w-24 text-center">كمية الجرد</th>
                <th className="p-2.5 w-28 text-center bg-signal/10 text-signal">الكمية (السيستم)</th>
                <th className="p-2.5 w-24 text-center">السعر</th>
                <th className="p-2.5 min-w-[120px]">المُبلِغ / المكان</th>
                <th className="p-2.5 w-40 text-center sticky left-0 bg-canvas border-r border-graphite/15">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite/10 text-xs">
              {loading &&
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={13} className="p-3">
                      <div className="h-7 bg-graphite/10 rounded-sm w-full" />
                    </td>
                  </tr>
                ))}

              {!loading &&
                (Array.isArray(items) ? items : []).map((p, idx) => {
                  const row = rowStates[p.id] || {};
                  const productUrl = row.photoProductUrl || p.photoProductUrl;
                  const barcodeUrl = p.photoBarcodeUrl;
                  const photo = productUrl || barcodeUrl;
                  const rowPhotos: PhotoPreviewItem[] = [];
                  if (productUrl) {
                    rowPhotos.push({
                      url: productUrl,
                      title: row.name || p.name || "صورة المنتج",
                      barcode: row.barcode || p.barcode,
                      subtitle: `المُبلِغ: ${p.reportedBy?.name || "موظف الجرد"} • الموقع: ${p.location || "غير محدد"} • صورة المنتج`,
                    });
                  }
                  if (barcodeUrl && barcodeUrl !== productUrl) {
                    rowPhotos.push({
                      url: barcodeUrl,
                      title: row.name || p.name || "صورة الباركود",
                      barcode: row.barcode || p.barcode,
                      subtitle: `المُبلِغ: ${p.reportedBy?.name || "موظف الجرد"} • الموقع: ${p.location || "غير محدد"} • صورة الباركود`,
                    });
                  }

                  return (
                    <tr key={p.id} className="hover:bg-signal/5 transition-colors">
                      <td className="p-2 text-center font-mono font-semibold text-graphite/60 tabular-nums">{idx + 1}</td>

                      <td className="p-2 text-center">
                        {rowPhotos.length > 0 ? (
                          <div className="flex items-center justify-center gap-1">
                            {rowPhotos.map((rp, rIdx) => (
                              <button
                                key={rIdx}
                                type="button"
                                onClick={() => setPhotoPreview({ items: rowPhotos, initialIndex: rIdx })}
                                className={`group relative ${rowPhotos.length > 1 ? "w-11 h-11" : "w-14 h-14"} rounded-sm border border-graphite/25 overflow-hidden bg-canvas cursor-pointer hover:border-signal transition-colors block shrink-0`}
                                title={rp.title}
                              >
                                <img src={rp.url} alt={rp.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                <span className="absolute inset-0 bg-ink/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                  <ZoomIn className="w-3.5 h-3.5" />
                                </span>
                                <span className="absolute bottom-0 inset-x-0 bg-ink/80 text-white text-[8px] font-semibold px-0.5 truncate">
                                  {rIdx === 0 && productUrl ? "المادة" : "الباركود"}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="inline-flex items-center justify-center w-14 h-14 rounded-sm bg-graphite/5 text-graphite/35">
                            <ImageIcon className="w-5 h-5" />
                          </span>
                        )}
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          className="w-full border border-graphite/25 rounded-sm px-2 py-1.5 font-mono font-semibold text-xs bg-white focus:border-signal outline-none"
                          value={row.barcode ?? ""}
                          onChange={(e) => handleFieldChange(p.id, "barcode", e.target.value)}
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          className="w-full border border-graphite/25 rounded-sm px-2 py-1.5 font-semibold text-xs bg-white text-ink focus:border-signal outline-none"
                          value={row.name ?? ""}
                          placeholder="اسم المادة..."
                          onChange={(e) => handleFieldChange(p.id, "name", e.target.value)}
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          className="w-full border border-graphite/25 rounded-sm px-2 py-1.5 text-xs bg-white focus:border-signal outline-none"
                          value={row.supplier ?? ""}
                          placeholder="المورد..."
                          onChange={(e) => handleFieldChange(p.id, "supplier", e.target.value)}
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          className="w-full border border-graphite/25 rounded-sm px-2 py-1.5 text-xs bg-white focus:border-signal outline-none"
                          value={row.category ?? ""}
                          placeholder="المجموعة..."
                          onChange={(e) => handleFieldChange(p.id, "category", e.target.value)}
                        />
                      </td>

                      <td className="p-2">
                        <input
                          type="text"
                          className="w-full border border-graphite/25 rounded-sm px-2 py-1.5 font-mono text-xs bg-white focus:border-signal outline-none"
                          value={row.accountNo ?? ""}
                          placeholder="كود الحسابات..."
                          onChange={(e) => handleFieldChange(p.id, "accountNo", e.target.value)}
                        />
                      </td>

                      <td className="p-2">
                        <select
                          className="w-full border border-graphite/25 rounded-sm px-1.5 py-1.5 text-xs font-semibold bg-white focus:border-signal outline-none"
                          value={row.unitName ?? "قطعة"}
                          onChange={(e) => handleFieldChange(p.id, "unitName", e.target.value)}
                        >
                          <option value="قطعة">قطعة</option>
                          <option value="صندوق">صندوق</option>
                          <option value="كرتونة">كرتونة</option>
                          <option value="طرد">طرد</option>
                          <option value="كيلو">كيلو</option>
                          <option value="جرام">جرام</option>
                          <option value="لتر">لتر</option>
                          <option value="متر">متر</option>
                        </select>
                      </td>

                      <td className="p-2 text-center">
                        <input
                          type="number"
                          step="any"
                          className="w-full border border-graphite/25 rounded-sm px-1.5 py-1.5 text-xs font-mono font-bold text-center bg-graphite/5 text-ink outline-none"
                          value={row.quantity ?? 1}
                          onChange={(e) => handleFieldChange(p.id, "quantity", parseFloat(e.target.value) || 0)}
                        />
                      </td>

                      <td className="p-2 text-center bg-signal/5">
                        <input
                          type="number"
                          step="any"
                          className="w-full border border-signal/50 rounded-sm px-1.5 py-1.5 text-xs font-mono font-bold text-center bg-white text-signal focus:border-signal outline-none"
                          value={row.systemQty ?? 0}
                          placeholder="0"
                          onChange={(e) => handleFieldChange(p.id, "systemQty", parseFloat(e.target.value) || 0)}
                        />
                      </td>

                      <td className="p-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          className="w-full border border-graphite/25 rounded-sm px-1.5 py-1.5 text-xs font-mono text-center bg-white outline-none"
                          value={row.price ?? ""}
                          placeholder="0.00"
                          onChange={(e) => handleFieldChange(p.id, "price", e.target.value)}
                        />
                      </td>

                      <td className="p-2 text-[11px] leading-tight">
                        <div className="font-semibold text-ink">{p.reportedBy?.name || "موظف الجرد"}</div>
                        <div className="text-graphite/60 text-[10px] mt-0.5">{p.location || "رف غير محدد"}</div>
                      </td>

                      <td className="p-2 text-center sticky left-0 bg-white border-r border-graphite/15">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleApprove(p.id)}
                            className="bg-good hover:bg-ink text-paper px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            title="اعتماد المادة وإضافتها للنظام"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{busyId === p.id ? "جارٍ..." : "اعتماد"}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => setItemToReject({ ...p, displayName: row.name || p.name || p.barcode })}
                            className="bg-white hover:bg-warn/10 text-warn border border-warn/40 px-2.5 py-1.5 rounded-sm text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            title="رفض المادة"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>رفض</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={13} className="p-10 text-center text-graphite/55 text-sm">
                    <div className="inline-flex flex-col items-center gap-2">
                      <CheckCircle2 className="w-7 h-7 text-good/70" />
                      <span>لا توجد مواد معلقة قيد المراجعة حالياً. كافة قراءات الجرد متطابقة مع قاعدة البيانات.</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reject Confirmation Modal (iFrame-safe) */}
      {itemToReject && (
        <div className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-[100] flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-white rounded-sm border border-warn/30 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3 text-warn">
              <div className="w-10 h-10 rounded-sm bg-warn/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-ink">تأكيد رفض المادة</h3>
                <p className="text-xs text-graphite/60">سيتم استبعاد هذا السجل من قائمة الانتظار</p>
              </div>
            </div>
            <div className="bg-canvas p-3 rounded-sm border border-graphite/15 text-xs">
              <div className="font-semibold text-ink">{itemToReject.displayName}</div>
              <div className="font-mono text-graphite/65 mt-1">الباركود: {itemToReject.barcode}</div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/10">
              <button
                type="button"
                onClick={() => setItemToReject(null)}
                disabled={busyId === itemToReject.id}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleRejectConfirm}
                disabled={busyId === itemToReject.id}
                className="bg-warn hover:bg-ink text-paper px-4 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer"
              >
                {busyId === itemToReject.id ? "جارٍ الرفض..." : "تأكيد الرفض"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Zoomable Photo Preview */}
      {photoPreview && (
        <PhotoPreviewModal
          items={photoPreview.items}
          initialIndex={photoPreview.initialIndex}
          onClose={() => setPhotoPreview(null)}
        />
      )}
    </div>
  );
}
