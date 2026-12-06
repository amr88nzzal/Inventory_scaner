import React, { useEffect, useState } from "react";
import { MapPin, Pencil, Plus, Printer, Trash2, Warehouse as WarehouseIcon, X } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import BarcodePrintModal, { BarcodeLabelItem } from "../components/BarcodePrintModal";

export default function Warehouses() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [locationsInput, setLocationsInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [editingWarehouse, setEditingWarehouse] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editLocationsInput, setEditLocationsInput] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [warehouseToDelete, setWarehouseToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [printLabels, setPrintLabels] = useState<{ title: string; labels: BarcodeLabelItem[] } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const whList = await api.listWarehouses();
      setWarehouses(Array.isArray(whList) ? whList : []);
    } catch (err: any) {
      setWarehouses([]);
      setFeedback({ type: "error", text: err?.message || "تعذر تحميل قائمة المستودعات." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const locations = locationsInput
        .split(/[،,\n]/)
        .map((l) => l.trim())
        .filter(Boolean);
      await api.createWarehouse({ name: name.trim(), locations });
      setName("");
      setLocationsInput("");
      setFeedback({ type: "success", text: "تمت إضافة المستودع بنجاح." });
      load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "حدث خطأ أثناء إضافة المستودع." });
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(w: any) {
    setEditingWarehouse(w);
    setEditName(w.name || "");
    setEditLocationsInput((w.locations || []).map((l: any) => l.label).join("، "));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingWarehouse || !editName.trim()) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const locations = editLocationsInput
        .split(/[،,\n]/)
        .map((l) => l.trim())
        .filter(Boolean);
      await api.updateWarehouse(editingWarehouse.id, {
        name: editName.trim(),
        locations,
      });
      setEditingWarehouse(null);
      setFeedback({ type: "success", text: "تم تحديث بيانات المستودع والمواقع بنجاح." });
      load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "تعذر تحديث بيانات المستودع." });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!warehouseToDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await api.deleteWarehouse(warehouseToDelete.id);
      setFeedback({ type: "success", text: `تم حذف المستودع (${warehouseToDelete.name}) بنجاح.` });
      setWarehouseToDelete(null);
      load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "تعذر حذف المستودع." });
      setWarehouseToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  function openShelfLabels(w: any) {
    const locs = Array.isArray(w.locations) ? w.locations : [];
    if (locs.length === 0) return;
    setPrintLabels({
      title: `ملصقات باركود رفوف: ${w.name}`,
      labels: locs.map((l: any) => ({
        code: l.label,
        title: l.label,
        subtitle: `المستودع: ${w.name}`,
      })),
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">المستودعات</h1>
        <p className="text-xs text-graphite/65 mt-1">
          إدارة المستودعات والأقسام أو الرفوف التابعة لكل مستودع وطباعة ملصقاتها
        </p>
      </div>

      {feedback && (
        <div
          className={`text-xs rounded-sm px-3 py-2.5 border font-medium flex items-center justify-between ${
            feedback.type === "success"
              ? "bg-good/10 text-good border-good/25"
              : "bg-warn/10 text-warn border-warn/25"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-bold opacity-60 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {loading &&
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="border border-graphite/15 rounded-sm bg-white p-4 animate-pulse">
                <div className="h-5 w-40 bg-graphite/10 rounded-sm mb-3" />
                <div className="h-4 w-64 bg-graphite/10 rounded-sm" />
              </div>
            ))}

          {!loading &&
            warehouses.map((w) => (
              <div key={w.id} className="border border-graphite/15 rounded-sm bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-ink flex items-center gap-2">
                    <WarehouseIcon className="w-4 h-4 text-signal shrink-0" />
                    <span>{w.name}</span>
                    <span className="text-xs text-graphite/55 font-mono tabular-nums font-normal">
                      · {w.locations?.length || 0} موقع
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {w.locations?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openShelfLabels(w)}
                        className="text-xs border border-graphite/20 hover:border-signal text-ink px-2.5 py-1 rounded-sm font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title="طباعة ملصقات الرفوف"
                      >
                        <Printer className="w-3.5 h-3.5 text-graphite/70" />
                        <span>ملصقات الرفوف</span>
                      </button>
                    )}

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(w)}
                          className="text-xs text-signal hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                        <span className="text-graphite/20">|</span>
                        <button
                          type="button"
                          onClick={() => setWarehouseToDelete(w)}
                          className="text-xs text-warn hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2.5 text-xs text-graphite/75">
                  {w.locations?.length > 0 ? (
                    w.locations.map((l: any, idx: number) => (
                      <span key={l.id} className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-graphite/45 shrink-0" />
                        <span>{l.label}</span>
                        {idx < w.locations.length - 1 && <span className="text-graphite/30 mr-1">/</span>}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-graphite/45">لا توجد أقسام أو رفوف محددة</span>
                  )}
                </div>
              </div>
            ))}

          {!loading && warehouses.length === 0 && (
            <div className="border border-graphite/15 rounded-sm bg-white p-8 text-center text-graphite/55 text-sm">
              لا توجد مستودعات مسجلة بعد. استخدم النموذج المجاور لإضافة أول مستودع.
            </div>
          )}
        </div>

        {isAdmin && (
          <form onSubmit={handleCreate} className="border border-graphite/15 rounded-sm bg-white p-5 h-fit space-y-3">
            <div className="font-semibold text-ink flex items-center gap-2 pb-2 border-b border-graphite/10">
              <Plus className="w-4 h-4 text-signal" />
              <span>إضافة مستودع جديد</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">اسم المستودع *</label>
              <input
                placeholder="مثال: المستودع الرئيسي"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">
                المواقع / الرفوف (افصل بينها بفاصلة أو سطر جديد)
              </label>
              <textarea
                placeholder="الواجهة رقم 1، صالة رقم 5، رف A1"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm h-24 focus:border-signal outline-none"
                value={locationsInput}
                onChange={(e) => setLocationsInput(e.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="w-full bg-ink text-paper py-2 px-4 rounded-sm text-sm font-semibold hover:bg-signal transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? "جارٍ الحفظ..." : "إضافة المستودع"}
            </button>
          </form>
        )}
      </div>

      {/* Edit Warehouse Modal */}
      {isAdmin && editingWarehouse && (
        <div
          className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in"
          dir="rtl"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-sm border border-graphite/20 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-graphite/10 pb-3">
              <h3 className="font-display font-bold text-base text-ink">تعديل المستودع والمواقع</h3>
              <button
                type="button"
                onClick={() => setEditingWarehouse(null)}
                className="text-graphite/50 hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">اسم المستودع *</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">
                المواقع / الرفوف (افصل بينها بفاصلة أو سطر جديد)
              </label>
              <textarea
                value={editLocationsInput}
                onChange={(e) => setEditLocationsInput(e.target.value)}
                placeholder="رف A1، رف A2، الصالة الرئيسية"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm h-28 focus:border-signal outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/10">
              <button
                type="button"
                onClick={() => setEditingWarehouse(null)}
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingEdit || !editName.trim()}
                className="bg-ink hover:bg-signal text-paper px-5 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? "جارٍ الحفظ..." : "حفظ التعديلات"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Warehouse Confirmation Modal */}
      {isAdmin && warehouseToDelete && (
        <div
          className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in"
          dir="rtl"
        >
          <div className="bg-white rounded-sm border border-warn/30 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3 text-warn">
              <div className="w-10 h-10 rounded-sm bg-warn/10 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-ink">تأكيد حذف المستودع</h3>
                <p className="text-xs text-graphite/60">سيتم حذف المستودع ورفوفه نهائياً</p>
              </div>
            </div>

            <div className="bg-canvas p-3 rounded-sm border border-graphite/15 text-xs space-y-1">
              <div className="font-bold text-ink text-sm">{warehouseToDelete.name}</div>
              <div className="text-graphite/65">
                عدد المواقع: {warehouseToDelete.locations?.length || 0}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/10">
              <button
                type="button"
                onClick={() => setWarehouseToDelete(null)}
                disabled={deleting}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="bg-warn hover:bg-ink text-paper px-4 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer"
              >
                {deleting ? "جارٍ الحذف..." : "نعم، حذف المستودع"}
              </button>
            </div>
          </div>
        </div>
      )}

      {printLabels && (
        <BarcodePrintModal
          title={printLabels.title}
          labels={printLabels.labels}
          onClose={() => setPrintLabels(null)}
        />
      )}
    </div>
  );
}
