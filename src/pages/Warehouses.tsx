import React, { useEffect, useState } from "react";
import { MapPin, Plus, Warehouse as WarehouseIcon } from "lucide-react";
import { api } from "../lib/api";

export default function Warehouses() {
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [locationsInput, setLocationsInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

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
        .split(/[،,]/)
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">المستودعات</h1>
        <p className="text-xs text-graphite/65 mt-1">إدارة المستودعات والأقسام أو الرفوف التابعة لكل مستودع</p>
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
          <button type="button" onClick={() => setFeedback(null)} className="font-bold opacity-60 hover:opacity-100 cursor-pointer">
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
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-ink flex items-center gap-2">
                    <WarehouseIcon className="w-4 h-4 text-signal shrink-0" />
                    <span>{w.name}</span>
                  </div>
                  <span className="text-xs text-graphite/55 font-mono tabular-nums">
                    {w.locations?.length || 0} موقع
                  </span>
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
              المواقع / الرفوف (افصل بينها بفاصلة)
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
      </div>
    </div>
  );
}
