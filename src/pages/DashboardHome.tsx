import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export default function DashboardHome() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ items: 0, warehouses: 0, employees: 0, pending: 0, tasksNeedingRecount: 0 });
  const [analytics, setAnalytics] = useState<{
    totalInventoryValue: number;
    pricedItemsCount: number;
    totalItemsCount: number;
    accuracyPct: number | null;
    auditedItemsCount: number;
    matchedItemsCount: number;
    totalVarianceValue: number;
    topVariances: Array<{
      taskId: string;
      taskNumber: string;
      warehouseName: string;
      barcode: string;
      name: string;
      systemQty: number;
      countedQty: number;
      varianceQty: number;
      varianceValue: number | null;
    }>;
  } | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  if (user?.role === "EMPLOYEE") {
    return <Navigate to="/tasks" replace />;
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [itemsCountRes, warehousesRes, usersRes, pendingRes, taskListRes, analyticsRes] = await Promise.all([
          api.countItems().catch(() => ({ count: 0 })),
          api.listWarehouses().catch(() => []),
          api.listUsers().catch(() => []),
          api.listPendingItems().catch(() => []),
          api.listTasks().catch(() => []),
          api.getDashboardAnalytics().catch(() => null),
        ]);

        const itemsCount = typeof itemsCountRes?.count === "number" ? itemsCountRes.count : 0;
        const warehouses = Array.isArray(warehousesRes) ? warehousesRes : [];
        const users = Array.isArray(usersRes) ? usersRes : [];
        const pending = Array.isArray(pendingRes) ? pendingRes : [];
        const taskList = Array.isArray(taskListRes) ? taskListRes : [];

        setTasks(taskList);
        if (analyticsRes && typeof analyticsRes === "object") {
          setAnalytics(analyticsRes);
        }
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
          <p className="text-xs text-graphite/65 mt-1">نظرة عامة على الأصناف والمستودعات ودقة الجرد ومهام التنفيذ</p>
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

      {/* Audit Accuracy & Valuation Analytics Row */}
      {!loading && analytics && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-graphite/15 rounded-sm bg-white p-4">
            <div className="text-xs text-graphite/65 font-medium">دقة الجرد العامة</div>
            <div
              className={`font-mono text-3xl font-semibold tabular-nums mt-1 ${
                analytics.accuracyPct === null
                  ? "text-graphite/40"
                  : analytics.accuracyPct >= 95
                  ? "text-good"
                  : analytics.accuracyPct >= 85
                  ? "text-signal"
                  : "text-warn"
              }`}
            >
              {analytics.accuracyPct !== null ? `${analytics.accuracyPct}%` : "—"}
            </div>
            <div className="text-xs text-graphite/60 mt-1.5 font-mono tabular-nums">
              {analytics.auditedItemsCount > 0
                ? `${analytics.matchedItemsCount.toLocaleString("en-US")} مطابق من أصل ${analytics.auditedItemsCount.toLocaleString("en-US")} صنف مجرود`
                : "لا توجد قراءات جرد محتسبة بعد"}
            </div>
          </div>

          <div className="border border-graphite/15 rounded-sm bg-white p-4">
            <div className="text-xs text-graphite/65 font-medium">القيمة الدفترية للمخزون</div>
            <div className="font-mono text-3xl font-semibold tabular-nums text-ink mt-1">
              {analytics.totalInventoryValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-graphite/60 mt-1.5 font-mono tabular-nums">
              أصناف مسعّرة: {analytics.pricedItemsCount.toLocaleString("en-US")} / {analytics.totalItemsCount.toLocaleString("en-US")}
            </div>
          </div>

          <div className="border border-graphite/15 rounded-sm bg-white p-4">
            <div className="text-xs text-graphite/65 font-medium">صافي قيمة فروقات الجرد</div>
            <div
              className={`font-mono text-3xl font-semibold tabular-nums mt-1 ${
                analytics.totalVarianceValue === 0
                  ? "text-good"
                  : analytics.totalVarianceValue < 0
                  ? "text-warn"
                  : "text-signal"
              }`}
            >
              {analytics.totalVarianceValue > 0
                ? `+${analytics.totalVarianceValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
                : analytics.totalVarianceValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-graphite/60 mt-1.5">
              إجمالي الأثر المالي للفروقات المسجلة
            </div>
          </div>
        </div>
      )}

      {/* Top Variances Table (if any) */}
      {!loading && analytics && analytics.topVariances.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-ink">أبرز فروقات الجرد المسجلة</h2>
            <Link to="/reports" className="text-xs text-signal hover:underline font-semibold inline-flex items-center gap-1">
              <span>التفاصيل في التقارير</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="border border-graphite/15 rounded-sm bg-white overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">الصنف</th>
                  <th className="px-4 py-2.5 font-semibold">المهمة / المستودع</th>
                  <th className="px-4 py-2.5 font-semibold">النظري</th>
                  <th className="px-4 py-2.5 font-semibold">المجرود</th>
                  <th className="px-4 py-2.5 font-semibold">الفرق</th>
                  <th className="px-4 py-2.5 font-semibold">الأثر المالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite/10">
                {analytics.topVariances.map((v, idx) => (
                  <tr key={`${v.taskId}-${v.barcode}-${idx}`} className="hover:bg-graphite/5 transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-ink">{v.name}</div>
                      <div className="font-mono text-xs text-graphite/60">{v.barcode}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-graphite/80">
                      <span className="font-mono font-semibold text-ink">{v.taskNumber}</span>
                      <span className="mx-1.5 text-graphite/35">·</span>
                      <span>{v.warehouseName}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">{v.systemQty.toLocaleString("en-US")}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums font-semibold">{v.countedQty.toLocaleString("en-US")}</td>
                    <td
                      className={`px-4 py-2.5 font-mono tabular-nums font-bold ${
                        v.varianceQty < 0 ? "text-warn" : "text-signal"
                      }`}
                    >
                      {v.varianceQty > 0 ? `+${v.varianceQty.toLocaleString("en-US")}` : v.varianceQty.toLocaleString("en-US")}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-xs">
                      {v.varianceValue !== null
                        ? v.varianceValue.toLocaleString("en-US", { maximumFractionDigits: 2 })
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
                <th className="px-4 py-2.5 font-semibold">نسبة الإنجاز</th>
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
                    <td className="px-4 py-3"><div className="h-4 w-24 bg-graphite/10 rounded-sm" /></td>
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
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-graphite/75">
                      {Number(t.scopedItemsCount) > 0
                        ? `${Number(t.progressPct || 0)}% (${Number(t.countedItemsCount || 0)}/${Number(t.scopedItemsCount)})`
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={t.status} />
                    </td>
                  </tr>
                ))}

              {!loading && tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-graphite/55 text-sm">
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
