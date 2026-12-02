import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export default function DashboardHome() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ items: 0, warehouses: 0, employees: 0, pending: 0, tasksNeedingRecount: 0 });
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  if (user?.role === "EMPLOYEE") {
    return <Navigate to="/tasks" replace />;
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [itemsCountRes, warehousesRes, usersRes, pendingRes, taskListRes] = await Promise.all([
          api.countItems().catch(() => ({ count: 0 })),
          api.listWarehouses().catch(() => []),
          api.listUsers().catch(() => []),
          api.listPendingItems().catch(() => []),
          api.listTasks().catch(() => []),
        ]);

        const itemsCount = typeof itemsCountRes?.count === "number" ? itemsCountRes.count : 0;
        const warehouses = Array.isArray(warehousesRes) ? warehousesRes : [];
        const users = Array.isArray(usersRes) ? usersRes : [];
        const pending = Array.isArray(pendingRes) ? pendingRes : [];
        const taskList = Array.isArray(taskListRes) ? taskListRes : [];

        setTasks(taskList);
        setStats({
          items: itemsCount,
          warehouses: warehouses.length,
          employees: users.filter((u: any) => u && u.role === "EMPLOYEE" && u.active !== false).length,
          pending: pending.length,
          tasksNeedingRecount: taskList.filter((t: any) => t && t.status === "NEEDS_RECOUNT").length,
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const cards = [
    { label: "الأصناف المسجّلة", value: stats.items, to: "/items" },
    { label: "المستودعات", value: stats.warehouses, to: "/warehouses" },
    { label: "الموظفون النشطون", value: stats.employees, to: "/employees" },
    { label: "مواد قيد المراجعة", value: stats.pending, alert: stats.pending > 0, to: "/pending-items" },
    { label: "مهام تحتاج إعادة عد", value: stats.tasksNeedingRecount, alert: stats.tasksNeedingRecount > 0, to: "/tasks" },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">لوحة القيادة</h1>
          <p className="text-xs text-graphite/65 mt-1">نظرة عامة على الأصناف والمستودعات وحالة مهام الجرد</p>
        </div>
        <Link
          to="/tasks"
          className="bg-ink text-paper px-4 py-2 rounded-sm text-sm font-semibold hover:bg-signal transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 w-fit"
        >
          <Plus className="w-4 h-4" />
          <span>إدارة وإسناد المهام</span>
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="border border-graphite/15 rounded-sm p-4 bg-white animate-pulse">
                <div className="h-8 w-16 bg-graphite/10 rounded-sm mb-2" />
                <div className="h-3 w-24 bg-graphite/10 rounded-sm" />
              </div>
            ))
          : cards.map((c) => (
              <Link
                key={c.label}
                to={c.to}
                className={`border rounded-sm p-4 transition-colors block hover:border-signal/60 ${
                  c.alert ? "border-warn/40 bg-warn/5" : "border-graphite/15 bg-white"
                }`}
              >
                <div className={`font-mono text-3xl font-semibold tabular-nums ${c.alert ? "text-warn" : "text-ink"}`}>
                  {c.value.toLocaleString("en-US")}
                </div>
                <div className="text-xs text-graphite/70 mt-1.5 font-medium">{c.label}</div>
              </Link>
            ))}
      </div>

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-ink">آخر مهام الجرد</h2>
          <Link to="/tasks" className="text-xs text-signal hover:underline font-semibold inline-flex items-center gap-1">
            <span>عرض الكل</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="border border-graphite/15 rounded-sm bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
              <tr>
                <th className="px-4 py-2.5 font-semibold">رقم المهمة</th>
                <th className="px-4 py-2.5 font-semibold">المستودع</th>
                <th className="px-4 py-2.5 font-semibold">الموظفون</th>
                <th className="px-4 py-2.5 font-semibold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite/10">
              {loading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-28 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-36 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-4 py-3"><div className="h-5 w-20 bg-graphite/10 rounded-sm" /></td>
                  </tr>
                ))}

              {!loading &&
                (Array.isArray(tasks) ? tasks : []).slice(0, 8).map((t) => (
                  <tr key={t.id} className="hover:bg-graphite/5 transition-colors">
                    <td className="px-4 py-2.5 font-mono font-semibold text-ink">{t.taskNumber}</td>
                    <td className="px-4 py-2.5">{t.warehouse?.name || "—"}</td>
                    <td className="px-4 py-2.5 text-graphite/80">
                      {t.assignees?.map((a: any) => a.user?.name).filter(Boolean).join("، ") || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={t.status} />
                    </td>
                  </tr>
                ))}

              {!loading && tasks.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-graphite/55 text-sm">
                    لا توجد مهام جرد بعد.{" "}
                    <Link to="/tasks" className="text-signal font-semibold hover:underline">
                      إسناد أول مهمة
                    </Link>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    ASSIGNED: { label: "مسندة", cls: "bg-graphite/10 text-graphite border-graphite/15" },
    IN_PROGRESS: { label: "قيد التنفيذ", cls: "bg-signal/10 text-signal border-signal/25" },
    PENDING_REVIEW: { label: "بانتظار الاعتماد", cls: "bg-good/10 text-good border-good/25" },
    NEEDS_RECOUNT: { label: "تحتاج إعادة عد", cls: "bg-warn/10 text-warn border-warn/25" },
    APPROVED: { label: "معتمدة", cls: "bg-good/15 text-good border-good/30" },
  };
  const s = map[status] || { label: status, cls: "bg-graphite/10 text-graphite border-graphite/15" };
  return (
    <span className={`px-2 py-0.5 rounded-sm text-xs font-semibold border whitespace-nowrap inline-block ${s.cls}`}>
      {s.label}
    </span>
  );
}
