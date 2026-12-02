import React, { useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { api } from "../lib/api";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مسؤول النظام",
  REVIEWER: "مراجع",
  EMPLOYEE: "موظف جرد",
};

export default function Employees() {
  const [users, setUsers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: "", username: "", password: "", role: "EMPLOYEE", warehouseScope: [] as string[] });
  const [saving, setSaving] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [userList, whList] = await Promise.all([
        api.listUsers(),
        api.listWarehouses(),
      ]);
      setUsers(Array.isArray(userList) ? userList : []);
      setWarehouses(Array.isArray(whList) ? whList : []);
    } catch (err: any) {
      console.error(err);
      setUsers([]);
      setWarehouses([]);
      setFeedback({ type: "error", text: err?.message || "تعذر تحميل قائمة الموظفين" });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await api.createUser({
        ...form,
        name: form.name.trim(),
        username: form.username.trim(),
      });
      setForm({ name: "", username: "", password: "", role: "EMPLOYEE", warehouseScope: [] });
      setFeedback({ type: "success", text: "تمت إضافة الموظف بنجاح." });
      load();
    } catch (err: any) {
      const raw = err?.message || "حدث خطأ أثناء إضافة الموظف.";
      setFeedback({
        type: "error",
        text: raw.includes("already taken") ? "اسم المستخدم محجوز مسبقاً." : raw,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(id: string) {
    setFeedback(null);
    try {
      await api.deactivateUser(id);
      setConfirmDeactivateId(null);
      setFeedback({ type: "success", text: "تم تعطيل حساب الموظف بنجاح." });
      load();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "تعذر تعطيل الحساب." });
    }
  }

  function toggleScope(id: string) {
    setForm((f) => ({
      ...f,
      warehouseScope: f.warehouseScope.includes(id) ? f.warehouseScope.filter((w) => w !== id) : [...f.warehouseScope, id],
    }));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">الموظفون</h1>
        <p className="text-xs text-graphite/65 mt-1">إدارة حسابات الموظفين والمراجعين وتحديد صلاحيات المستودعات</p>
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
        <div className="lg:col-span-2 border border-graphite/15 rounded-sm bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
              <tr>
                <th className="px-4 py-2.5 font-semibold">الاسم</th>
                <th className="px-4 py-2.5 font-semibold">اسم المستخدم</th>
                <th className="px-4 py-2.5 font-semibold">الدور</th>
                <th className="px-4 py-2.5 font-semibold">نطاق الوصول</th>
                <th className="px-4 py-2.5 font-semibold">الحالة</th>
                <th className="px-4 py-2.5 font-semibold text-center">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite/10">
              {loading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-3"><div className="h-4 w-28 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-16 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-14 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-12 bg-graphite/10 rounded-sm mx-auto" /></td>
                  </tr>
                ))}

              {!loading &&
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-graphite/5 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-ink">{u.name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-graphite/80">{u.username}</td>
                    <td className="px-4 py-2.5 text-xs">{ROLE_LABELS[u.role] || u.role}</td>
                    <td className="px-4 py-2.5 text-xs text-graphite/70 tabular-nums">
                      {u.warehouseScope?.length ? `${u.warehouseScope.length} مستودع` : "كل المستودعات"}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className={u.active ? "text-good font-semibold" : "text-graphite/45"}>
                        {u.active ? "نشط" : "معطّل"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center whitespace-nowrap">
                      {u.active && (
                        confirmDeactivateId === u.id ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => handleDeactivate(u.id)}
                              className="text-warn font-bold hover:underline cursor-pointer"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeactivateId(null)}
                              className="text-graphite/60 hover:text-ink cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeactivateId(u.id)}
                            className="text-warn hover:underline text-xs font-semibold cursor-pointer"
                          >
                            تعطيل
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}

              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-graphite/55 text-sm">
                    لا يوجد موظفون مسجلون بعد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleCreate} className="border border-graphite/15 rounded-sm bg-white p-5 h-fit space-y-3">
          <div className="font-semibold text-ink flex items-center gap-2 pb-2 border-b border-graphite/10">
            <UserPlus className="w-4 h-4 text-signal" />
            <span>إضافة موظف جديد</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-graphite/70 mb-1">الاسم الكامل *</label>
            <input
              placeholder="مثال: أحمد محمد"
              className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-graphite/70 mb-1">اسم المستخدم *</label>
            <input
              placeholder="ahmed"
              className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono focus:border-signal outline-none"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-graphite/70 mb-1">كلمة المرور *</label>
            <input
              type="password"
              placeholder="6 أحرف على الأقل"
              minLength={6}
              className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-graphite/70 mb-1">الدور الوظيفي</label>
            <select
              className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none bg-white"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="EMPLOYEE">موظف جرد</option>
              <option value="REVIEWER">مراجع</option>
              <option value="ADMIN">مسؤول النظام</option>
            </select>
          </div>

          <div>
            <div className="text-xs text-graphite/70 font-semibold mb-1.5">
              نطاق المستودعات <span className="font-normal text-graphite/55">(اختياري)</span>
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto border border-graphite/15 rounded-sm p-2.5 bg-canvas/50">
              {warehouses.map((w) => (
                <label key={w.id} className="flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input type="checkbox" checked={form.warehouseScope.includes(w.id)} onChange={() => toggleScope(w.id)} />
                  <span>{w.name}</span>
                </label>
              ))}
              {warehouses.length === 0 && (
                <div className="text-xs text-graphite/45">لا توجد مستودعات بعد — يُسمح بالكل افتراضياً.</div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-ink text-paper py-2 px-4 rounded-sm text-sm font-semibold hover:bg-signal transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? "جارٍ الحفظ..." : "إضافة الموظف"}
          </button>
        </form>
      </div>
    </div>
  );
}
