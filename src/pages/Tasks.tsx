import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CloudUpload, Download, FileSpreadsheet, Layers, MapPin, PackageX, Plus, ScanBarcode, Volume2, VolumeX, WifiOff, X, ZoomIn } from "lucide-react";
import { api } from "../lib/api";
import { StatusBadge } from "./DashboardHome";
import { useAuth } from "../context/AuthContext";
import CameraScanner from "../components/CameraScanner";
import PhotoPreviewModal, { PhotoPreviewItem } from "../components/PhotoPreviewModal";
import { isScannerFeedbackEnabled, playErrorBeep, playSuccessBeep, setScannerFeedbackEnabled } from "../lib/audio";
import { compressImageFile } from "../lib/imageCompression";
import { evaluateQuantityExpression, normalizeNumericExpressionInput } from "../lib/mathExpr";
import {
  cacheItemsForOffline,
  enqueueOfflineScan,
  getTaskOfflineQueue,
  lookupCachedBarcode,
  removeSyncedFromOfflineQueue,
  searchCachedItems,
  QueuedScanRecord,
} from "../lib/offlineQueue";

export default function Tasks() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);
  const [reportSummaries, setReportSummaries] = useState<Record<string, any>>({});
  const [activeCountTask, setActiveCountTask] = useState<any | null>(null);

  async function load() {
    setLoading(true);
    try {
      if (user?.role === "EMPLOYEE") {
        const myTasks = await api.listMyTasks();
        setTasks(Array.isArray(myTasks) ? myTasks : []);
      } else {
        const [taskList, warehouseList, userList, itemList] = await Promise.all([
          api.listTasks().catch(() => []),
          api.listWarehouses().catch(() => []),
          api.listUsers().catch(() => []),
          api.listItems().catch(() => []),
        ]);
        setTasks(Array.isArray(taskList) ? taskList : []);
        setWarehouses(Array.isArray(warehouseList) ? warehouseList : []);
        setEmployees(Array.isArray(userList) ? userList.filter((u: any) => u && u.role !== "ADMIN") : []);
        setItems(Array.isArray(itemList) ? itemList : []);
      }
    } catch (err: any) {
      console.error(err);
      setTasks([]);
      setPageError(err?.message || "تعذر تحميل مهام الجرد.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [user]);

  async function handleGenerate(taskId: string) {
    setGenerating(taskId);
    setPageError(null);
    try {
      const res = await api.generateReport(taskId);
      setReportSummaries((s) => ({ ...s, [taskId]: res }));
      load();
    } catch (err: any) {
      setPageError(err?.message || "تعذر توليد التقرير النهائي.");
    } finally {
      setGenerating(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            {user?.role === "EMPLOYEE" ? "مهام الجرد المسندة لي" : "إدارة مهام الجرد"}
          </h1>
          <p className="text-xs text-graphite/65 mt-1">
            {user?.role === "EMPLOYEE"
              ? "اختر المهمة المسندة إليك للبدء في مسح وتجميع قراءات الجرد للمواقع المحددة."
              : "إنشاء مهام الجرد وتوزيعها على الموظفين وتوليد تقارير المطابقة."}
          </p>
        </div>
        {user?.role === "ADMIN" && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="bg-ink text-paper px-4 py-2 rounded-sm text-sm hover:bg-signal transition-colors font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 w-fit"
          >
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? "إلغاء" : "إسناد مهمة جديدة"}</span>
          </button>
        )}
      </div>

      {pageError && (
        <div className="text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm px-3 py-2.5 font-medium flex items-center justify-between">
          <span>{pageError}</span>
          <button type="button" onClick={() => setPageError(null)} className="font-bold opacity-60 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showForm && user?.role === "ADMIN" && (
        <TaskForm
          warehouses={warehouses}
          employees={employees}
          items={items}
          onCreated={() => {
            setShowForm(false);
            load();
          }}
        />
      )}

      <div className="space-y-4">
        {loading &&
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="border border-graphite/15 rounded-sm bg-white p-5 animate-pulse">
              <div className="h-5 w-32 bg-graphite/10 rounded-sm mb-3" />
              <div className="h-4 w-64 bg-graphite/10 rounded-sm" />
            </div>
          ))}

        {!loading &&
          (Array.isArray(tasks) ? tasks : []).map((t) => {
            const summary = reportSummaries[t.id];
            return (
              <div key={t.id} className="border border-graphite/15 rounded-sm bg-white p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono font-bold text-lg text-ink">{t.taskNumber}</span>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="text-sm text-graphite/75 mt-2 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          <span className="text-xs text-graphite/55">المستودع: </span>
                          <span className="font-semibold text-ink">{t.warehouse?.name}</span>
                        </span>
                        {t.locationScope && (
                          <span className="text-signal text-xs font-semibold inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{t.locationScope}</span>
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-xs text-graphite/55">الموظفون المسندون: </span>
                        <span className="font-medium text-ink">
                          {t.assignees?.map((a: any) => a.user?.name).filter(Boolean).join("، ") || "لم يعين أحد"}
                        </span>
                      </div>
                      {Number(t.scopedItemsCount) > 0 && (
                        <div className="pt-1 max-w-md">
                          <div className="flex items-center justify-between text-[11px] text-graphite/70 mb-1 font-mono tabular-nums">
                            <span>
                              نسبة الإنجاز: {Number(t.countedItemsCount || 0).toLocaleString("en-US")} / {Number(t.scopedItemsCount).toLocaleString("en-US")} صنف
                            </span>
                            <span className="font-bold text-ink">{Number(t.progressPct || 0)}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-graphite/10 rounded-xs overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                t.status === "NEEDS_RECOUNT" ? "bg-warn" : Number(t.progressPct) >= 100 ? "bg-good" : "bg-signal"
                              }`}
                              style={{ width: `${Math.min(100, Number(t.progressPct || 0))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveCountTask(t)}
                      className="bg-signal text-paper px-4 py-2 rounded-sm text-sm font-semibold hover:bg-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ScanBarcode className="w-4 h-4" />
                      <span>بدء / تنفيذ الجرد</span>
                    </button>

                    {user?.role === "ADMIN" && t.status !== "APPROVED" && (
                      <button
                        type="button"
                        onClick={() => handleGenerate(t.id)}
                        disabled={generating === t.id}
                        className="text-xs border border-graphite/25 px-3.5 py-2 rounded-sm hover:border-signal transition-colors font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-graphite/70" />
                        <span>{generating === t.id ? "جارٍ التوليد..." : "توليد التقرير النهائي"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {summary && (
                  <div className="mt-4 border-t border-graphite/10 pt-3 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-graphite/65 bg-canvas">
                        <tr>
                          <th className="text-right py-2 px-2.5 font-semibold">الباركود</th>
                          <th className="text-right py-2 px-2.5 font-semibold">اسم الصنف</th>
                          {t.showVarianceAtEnd && <th className="text-right py-2 px-2.5 font-semibold">الفرق</th>}
                          <th className="text-right py-2 px-2.5 font-semibold">إعادة عد؟</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-graphite/10">
                        {summary.summary.map((row: any, i: number) => (
                          <tr key={i}>
                            <td className="py-2 px-2.5 font-mono">{row.barcode}</td>
                            <td className="py-2 px-2.5">{row.name}</td>
                            {t.showVarianceAtEnd && (
                              <td className={`py-2 px-2.5 font-mono font-bold tabular-nums ${row.flaggedForRecount ? "text-warn" : "text-good"}`}>
                                {row.varianceQty} ({row.variancePct?.toFixed?.(1)}%)
                              </td>
                            )}
                            <td className={`py-2 px-2.5 font-semibold ${row.flaggedForRecount ? "text-warn" : "text-graphite/70"}`}>
                              {row.flaggedForRecount ? "نعم — يتطلب إعادة عد" : "لا"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {summary.report?.id && (
                      <button
                        type="button"
                        onClick={() => api.downloadReportCsv(summary.report.id)}
                        className="text-signal text-xs mt-3 inline-flex items-center gap-1.5 hover:underline font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تنزيل تقرير الفروقات CSV</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

        {!loading && tasks.length === 0 && (
          <div className="text-graphite/55 text-sm bg-white border border-graphite/15 p-10 text-center rounded-sm">
            {user?.role === "EMPLOYEE"
              ? "لا توجد مهام جرد مسندة لك حالياً. يرجى مراجعة مسؤول النظام."
              : "لا توجد مهام جرد مضافة بعد. اضغط على «إسناد مهمة جديدة» للبدء."}
          </div>
        )}
      </div>

      {activeCountTask && (
        <AuditCounterModal
          task={activeCountTask}
          onClose={() => setActiveCountTask(null)}
          onScanDone={() => load()}
        />
      )}
    </div>
  );
}

function TaskForm({
  warehouses,
  employees,
  items,
  onCreated,
}: {
  warehouses: any[];
  employees: any[];
  items: any[];
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    warehouseId: "",
    taskNumber: "",
    assigneeUserIds: [] as string[],
    scopeType: "ALL" as "ALL" | "CATEGORY" | "SUPPLIER" | "ITEM_LIST",
    scopeValue: "",
    locationScope: "",
    startTime: "",
    blindCount: false,
    showVarianceAtEnd: true,
    generalRecountTolerancePct: "10",
    aggregateAcrossLocations: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLocationsDropdown, setShowLocationsDropdown] = useState(false);

  // Compute unique suppliers and categories loaded from items
  const uniqueSuppliers = Array.from(new Set(items.map((it) => it.supplier).filter(Boolean))) as string[];
  const uniqueCategories = Array.from(new Set(items.map((it) => it.category).filter(Boolean))) as string[];

  function toggleAssignee(id: string) {
    setForm((f) => ({
      ...f,
      assigneeUserIds: f.assigneeUserIds.includes(id) ? f.assigneeUserIds.filter((a) => a !== id) : [...f.assigneeUserIds, id],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedStartTime = new Date(form.startTime);
    if (!form.startTime || Number.isNaN(parsedStartTime.getTime())) {
      setError("يرجى إدخال وقت بدء صالح.");
      return;
    }

    const rawTolerance = String(form.generalRecountTolerancePct).trim();
    const parsedTolerance = rawTolerance === "" ? undefined : Number(rawTolerance);
    if (parsedTolerance !== undefined && (!Number.isFinite(parsedTolerance) || parsedTolerance < 0 || parsedTolerance > 99999999)) {
      setError("نسبة التفاوت العامة يجب أن تكون بين 0 و 99,999,999.");
      return;
    }

    setSaving(true);
    try {
      await api.createTask({
        ...form,
        generalRecountTolerancePct: parsedTolerance,
        startTime: parsedStartTime.toISOString(),
      });
      onCreated();
    } catch (err: any) {
      setError(err?.message || "حدث خطأ أثناء إسناد المهمة.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border border-graphite/15 rounded-sm bg-white p-5 mb-8">
      {error && (
        <div className="mb-4 text-xs text-warn bg-warn/10 border border-warn/30 rounded-sm px-3 py-2 font-semibold">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-graphite/60 mb-1 font-bold">رقم المهمة</label>
          <input
            className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm font-mono mb-3"
            value={form.taskNumber}
            onChange={(e) => setForm({ ...form, taskNumber: e.target.value })}
            required
          />

          <label className="block text-xs text-graphite/60 mb-1 font-bold">المستودع</label>
          <select
            className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3"
            value={form.warehouseId}
            onChange={(e) => setForm({ ...form, warehouseId: e.target.value, locationScope: "" })}
            required
          >
            <option value="">اختر مستودعاً</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>

          <label className="block text-xs text-graphite/60 mb-1 font-bold">موقع الجرد المحدد (الرفوف/الأقسام المحددة)</label>
          {(() => {
            const selectedWarehouse = warehouses.find((w) => w.id === form.warehouseId);
            const warehouseLocations = selectedWarehouse?.locations || [];
            if (warehouseLocations.length > 0) {
              return (
                <div className="relative mb-3">
                  <button
                    type="button"
                    onClick={() => setShowLocationsDropdown(!showLocationsDropdown)}
                    className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm bg-white text-right flex items-center justify-between focus:border-signal"
                  >
                    <span className="truncate">
                      {form.locationScope || "اختر الأقسام/الرفوف المسجلة..."}
                    </span>
                    <span className="text-graphite/40 text-xs">▼</span>
                  </button>

                  {showLocationsDropdown && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setShowLocationsDropdown(false)} />
                      <div className="absolute right-0 left-0 mt-1 border border-graphite/15 bg-white rounded-sm shadow-lg max-h-[160px] overflow-y-auto z-20 p-2 space-y-1">
                        {warehouseLocations.map((loc: any) => {
                          const selectedLabels = form.locationScope ? form.locationScope.split(" + ") : [];
                          const isChecked = selectedLabels.includes(loc.label);
                          return (
                            <label
                              key={loc.id}
                              className="flex items-center gap-2 text-xs p-1.5 hover:bg-graphite/5 rounded-xs cursor-pointer select-none font-medium text-ink"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                className="rounded-xs text-signal focus:ring-signal"
                                onChange={() => {
                                  let newList = [...selectedLabels];
                                  if (isChecked) {
                                    newList = newList.filter((l) => l !== loc.label);
                                  } else {
                                    newList = [...newList, loc.label];
                                  }
                                  setForm({ ...form, locationScope: newList.join(" + ") });
                                }}
                              />
                              <span>{loc.label}</span>
                              {isChecked && <span className="text-signal mr-auto font-bold">✓</span>}
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            } else {
              return (
                <input
                  type="text"
                  placeholder={form.warehouseId ? "لا توجد أقسام مسجلة لهذا المستودع — اكتبها يدوياً هنا" : "يرجى اختيار المستودع أولاً"}
                  disabled={!form.warehouseId}
                  className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3 focus:border-signal disabled:bg-graphite/5"
                  value={form.locationScope}
                  onChange={(e) => setForm({ ...form, locationScope: e.target.value })}
                />
              );
            }
          })()}

          <label className="block text-xs text-graphite/60 mb-1 font-bold">وقت البدء</label>
          <input
            type="datetime-local"
            className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3"
            value={form.startTime}
            onChange={(e) => setForm({ ...form, startTime: e.target.value })}
            required
          />
        </div>

        <div>
          <label className="block text-xs text-graphite/60 mb-1 font-bold">الموظفون المسندون</label>
          <div className="space-y-1 mb-3 border border-graphite/10 p-3 rounded-sm max-h-[140px] overflow-y-auto">
            {employees.map((emp) => (
              <label key={emp.id} className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input type="checkbox" checked={form.assigneeUserIds.includes(emp.id)} onChange={() => toggleAssignee(emp.id)} />
                {emp.name}
              </label>
            ))}
            {employees.length === 0 && (
              <div className="text-xs text-warn bg-warn/5 border border-warn/15 rounded-sm p-2 font-medium">
                ⚠️ لا يوجد موظفو جرد مضافون حالياً في قاعدة البيانات. 
                <p className="mt-1">يرجى إضافة موظفين أولاً من قسم "الموظفون" في القائمة الجانبية لتتمكن من إسناد المهمة إليهم.</p>
              </div>
            )}
          </div>

          <label className="block text-xs text-graphite/60 mb-1 font-bold">نطاق الأصناف</label>
          <select
            className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3"
            value={form.scopeType}
            onChange={(e) => setForm({ ...form, scopeType: e.target.value as any, scopeValue: "" })}
          >
            <option value="ALL">كل الأصناف</option>
            <option value="CATEGORY">مجموعة أو فئة محددة</option>
            <option value="SUPPLIER">مورّد محدد</option>
            <option value="ITEM_LIST">قائمة أصناف محددة</option>
          </select>

          {form.scopeType === "SUPPLIER" && (
            <div>
              <label className="block text-xs text-graphite/60 mb-1">اختر المورّد من القائمة</label>
              {uniqueSuppliers.length > 0 ? (
                <select
                  className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3 focus:border-signal"
                  value={form.scopeValue}
                  onChange={(e) => setForm({ ...form, scopeValue: e.target.value })}
                  required
                >
                  <option value="">اختر المورّد...</option>
                  {uniqueSuppliers.map((sup) => (
                    <option key={sup} value={sup}>{sup}</option>
                  ))}
                </select>
              ) : (
                <div className="text-xs text-warn mb-3">⚠️ لم يتم استيراد أي موردين بعد. يرجى رفع ملف الأصناف أولاً.</div>
              )}
            </div>
          )}

          {form.scopeType === "CATEGORY" && (
            <div>
              <label className="block text-xs text-graphite/60 mb-1">اختر المجموعة / الفئة</label>
              {uniqueCategories.length > 0 ? (
                <select
                  className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3 focus:border-signal"
                  value={form.scopeValue}
                  onChange={(e) => setForm({ ...form, scopeValue: e.target.value })}
                  required
                >
                  <option value="">اختر الفئة / المجموعة...</option>
                  {uniqueCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              ) : (
                <div className="text-xs text-warn mb-3">⚠️ لم يتم استيراد أي مجموعات بعد. يرجى رفع ملف الأصناف أولاً.</div>
              )}
            </div>
          )}

          {form.scopeType === "ITEM_LIST" && (
            <input
              placeholder="معرّفات الأصناف مفصولة بفاصلة"
              className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3 font-mono"
              value={form.scopeValue}
              onChange={(e) => setForm({ ...form, scopeValue: e.target.value })}
              required
            />
          )}

          <label className="block text-xs text-graphite/60 mb-1 font-bold">نسبة تفاوت إعادة العد العامة (%)</label>
          <input
            type="number"
            min={0}
            max={99999999}
            step="any"
            className="w-full border border-graphite/20 rounded-sm px-3 py-2 text-sm mb-3 font-mono"
            value={form.generalRecountTolerancePct}
            onChange={(e) => setForm({ ...form, generalRecountTolerancePct: e.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input type="checkbox" checked={form.blindCount} onChange={(e) => setForm({ ...form, blindCount: e.target.checked })} />
            جرد أعمى (إخفاء الرصيد النظري عن الموظف)
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input type="checkbox" checked={form.showVarianceAtEnd} onChange={(e) => setForm({ ...form, showVarianceAtEnd: e.target.checked })} />
            إظهار الفوارق عند نهاية الجرد
          </label>
        </div>
        <div>
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.aggregateAcrossLocations}
              onChange={(e) => setForm({ ...form, aggregateAcrossLocations: e.target.checked })}
            />
            تجميع الكميات تلقائياً عبر المواقع (بدلاً من إبقائها متسلسلة)
          </label>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving || form.assigneeUserIds.length === 0 || !form.warehouseId}
        className="mt-6 bg-ink text-paper px-6 py-2 rounded-sm text-sm hover:bg-signal transition-colors disabled:opacity-40 font-bold cursor-pointer"
      >
        {saving ? "جارٍ الإسناد..." : "إسناد المهمة"}
      </button>
    </form>
  );
}

function AuditCounterModal({
  task,
  onClose,
  onScanDone,
}: {
  task: any;
  onClose: () => void;
  onScanDone: () => void;
}) {
  // Assigned warehouse strictly locked to task
  const assignedWarehouseId = task.warehouseId;
  const assignedWarehouseName = task.warehouse?.name || "المستودع المخصص بالمهمة";

  // Derive assigned shelves strictly from the task scope and warehouse locations
  const assignedTaskShelves = React.useMemo(() => {
    const list: string[] = [];

    if (task.locationScope) {
      const parts = task.locationScope
        .split(/[\+\,\n]/)
        .map((s: string) => s.trim())
        .filter((s: string) => s.length > 0 && s !== "جميع الرفوف");
      list.push(...parts);
    }

    if (task.warehouse?.locations?.length > 0) {
      task.warehouse.locations.forEach((l: any) => {
        const locLabel = l.label || l.name;
        if (locLabel && !list.includes(locLabel)) {
          list.push(locLabel);
        }
      });
    }

    if (list.length === 0) {
      if (task.locationScope && task.locationScope !== "جميع الرفوف") {
        list.push(task.locationScope);
      } else {
        list.push("رف 1", "رف 2", "رف 3");
      }
    }

    return Array.from(new Set(list));
  }, [task]);

  const [activeLocation, setActiveLocation] = useState<string>(
    assignedTaskShelves[0] || "رف 1"
  );

  // Camera Barcode Scanner State
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [cameraAutoSave, setCameraAutoSave] = useState(false);

  const FOCUS_QTY_STORAGE_KEY = "inventory_focus_qty_after_scan";

  // Search & input state
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [, setSearching] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [selectedUnitName, setSelectedUnitName] = useState<string>("قطعة");
  const [selectedQtyPerUnit, setSelectedQtyPerUnit] = useState<number>(1);
  const [selectedBarcodeScanned, setSelectedBarcodeScanned] = useState<string>("");
  const [matchedPackagingHint, setMatchedPackagingHint] = useState<string | null>(null);
  const [entryQtyText, setEntryQtyText] = useState<string>("1");
  const [focusQtyAfterScan, setFocusQtyAfterScan] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FOCUS_QTY_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [resolvingBarcode, setResolvingBarcode] = useState(false);
  const [condition, setCondition] = useState<"NORMAL" | "DAMAGED">("NORMAL");
  const [photoUrl, setPhotoUrl] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  // Offline Queue State
  const [offlineQueue, setOfflineQueue] = useState<QueuedScanRecord[]>(() => getTaskOfflineQueue(task.id));
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Comprehensive Edit Modal State
  const [editingScan, setEditingScan] = useState<any | null>(null);
  const [editLocation, setEditLocation] = useState<string>("");
  const [editQtyText, setEditQtyText] = useState<string>("1");
  const [editUnitName, setEditUnitName] = useState<string>("قطعة");
  const [editQtyPerUnit, setEditQtyPerUnit] = useState<number>(1);
  const [editCondition, setEditCondition] = useState<"NORMAL" | "DAMAGED">("NORMAL");
  const [editPhotoUrl, setEditPhotoUrl] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Status & notifications
  const [savingScan, setSavingScan] = useState(false);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [showFinalSubmitConfirmModal, setShowFinalSubmitConfirmModal] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [recentScans, setRecentScans] = useState<any[]>([]);
  const [loadingScans, setLoadingScans] = useState(false);
  const [scanPage, setScanPage] = useState<number>(1);
  const [scanPageSize, setScanPageSize] = useState<number | "all">(50);
  const [scanLocationFilter, setScanLocationFilter] = useState<string>("");
  const [recordToDelete, setRecordToDelete] = useState<any | null>(null);
  const [deletingRecord, setDeletingRecord] = useState(false);
  const [tableSearchQuery, setTableSearchQuery] = useState("");
  const [debouncedTableSearch, setDebouncedTableSearch] = useState("");
  const [scanMeta, setScanMeta] = useState<{
    page: number;
    pageSize: number | "all";
    totalPages: number;
    filteredCount: number;
    filteredQtyInUnit: number;
    filteredQtyInBaseUnits: number;
    totalCount: number;
    totalQtyInUnit: number;
    totalQtyInBaseUnits: number;
  }>({
    page: 1,
    pageSize: 50,
    totalPages: 1,
    filteredCount: 0,
    filteredQtyInUnit: 0,
    filteredQtyInBaseUnits: 0,
    totalCount: 0,
    totalQtyInUnit: 0,
    totalQtyInBaseUnits: 0,
  });
  const [photoPreview, setPhotoPreview] = useState<{ items: PhotoPreviewItem[]; initialIndex: number } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isScannerFeedbackEnabled());
  const [counterTab, setCounterTab] = useState<"movements" | "consolidated" | "unscanned" | "recount">(
    task.status === "NEEDS_RECOUNT" ? "recount" : "movements"
  );
  const [taskSummary, setTaskSummary] = useState<{
    blindCount: boolean;
    totalRecordsCount: number;
    totalScopedItems: number;
    countedScopedItems: number;
    unscannedCount: number;
    progressPct: number;
    consolidated: any[];
    recountItems: any[];
    unscannedItems: any[];
  } | null>(null);

  function openScanPhotoPreview(targetRecord: any) {
    const withPhotos = recentScans.filter((s) => Boolean(s?.photoUrl));
    const items: PhotoPreviewItem[] = withPhotos.map((s) => ({
      url: s.photoUrl,
      title: s.item?.name || "صنف قيد المراجعة",
      barcode: s.barcodeScanned || s.barcode,
      subtitle: `الموقع: ${s.locationLabel || s.location || "—"} • الكمية: ${s.qtyInUnit} ${s.unitName || "قطعة"}${s.employee?.name ? ` • الموظف: ${s.employee.name}` : ""}`,
      badge: {
        label: s.condition === "DAMAGED" ? "تالف" : "سليم",
        tone: s.condition === "DAMAGED" ? "warn" : "good",
      },
    }));
    const idx = withPhotos.findIndex((s) => s.id === targetRecord.id);
    if (items.length > 0) {
      setPhotoPreview({ items, initialIndex: idx >= 0 ? idx : 0 });
    }
  }

  // Unknown item reporting state
  const [showPendingForm, setShowPendingForm] = useState(false);
  const [pendingBarcode, setPendingBarcode] = useState("");
  const [pendingName, setPendingName] = useState("");
  const [pendingPrice, setPendingPrice] = useState("");
  const [pendingSupplier, setPendingSupplier] = useState("");
  const [pendingCategory, setPendingCategory] = useState("");
  const [pendingAccountNo, setPendingAccountNo] = useState("");
  const [pendingUnitName, setPendingUnitName] = useState("قطعة");
  const [pendingQtyText, setPendingQtyText] = useState("1");
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState("");
  const [pendingPhotoBarcodeUrl, setPendingPhotoBarcodeUrl] = useState("");

  const inputRef = React.useRef<HTMLInputElement>(null);
  const qtyInputRef = React.useRef<HTMLInputElement>(null);

  const entryQtyEvalObj = React.useMemo(() => evaluateQuantityExpression(entryQtyText), [entryQtyText]);
  const entryQtyEval = entryQtyEvalObj.value;
  const hasEntryEquation = entryQtyEvalObj.isExpression;
  const parsedEntryQty = React.useMemo(() => {
    const trimmed = entryQtyText.trim();
    if (!trimmed) return 1;
    return entryQtyEval !== null && entryQtyEval > 0 ? entryQtyEval : 0;
  }, [entryQtyText, entryQtyEval]);

  const editQtyEvalObj = React.useMemo(() => evaluateQuantityExpression(editQtyText), [editQtyText]);
  const parsedEditQty = editQtyEvalObj.value;
  const hasEditEquation = editQtyEvalObj.isExpression;

  const pendingQtyEvalObj = React.useMemo(() => evaluateQuantityExpression(pendingQtyText), [pendingQtyText]);
  const parsedPendingQty = pendingQtyEvalObj.value;
  const hasPendingEquation = pendingQtyEvalObj.isExpression;

  function focusAndSelectQty() {
    setEntryQtyText("1");
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (qtyInputRef.current) {
          qtyInputRef.current.focus();
          qtyInputRef.current.select();
        }
      }, 20);
    });
  }

  function toggleFocusQtyAfterScan(checked: boolean) {
    setFocusQtyAfterScan(checked);
    try {
      localStorage.setItem(FOCUS_QTY_STORAGE_KEY, String(checked));
    } catch {
      // ignore storage quota errors
    }
    setTimeout(() => inputRef.current?.focus(), 20);
  }

  function applySelectedItem(item: any, rawQuery?: string) {
    setSelectedItem(item);
    const trimmed = (rawQuery || "").trim();
    const matchedUnit =
      item?.matchedUnit ||
      (trimmed ? item?.units?.find((u: any) => u.barcode && u.barcode === trimmed) : null) ||
      null;
    const baseUnit = item?.units?.find((u: any) => u.isBase) || item?.units?.[0];
    const activeUnit = matchedUnit || baseUnit;
    setSelectedUnitName(activeUnit?.unitName || "قطعة");
    setSelectedQtyPerUnit(Number(activeUnit?.qtyPerUnit) || 1);
    setSelectedBarcodeScanned(matchedUnit?.barcode || item?.barcode || trimmed);
    if (matchedUnit) {
      setMatchedPackagingHint(
        `تم التعرف على باركود التعبئة: ${matchedUnit.unitName} (${matchedUnit.qtyPerUnit} من الوحدة الأساسية)`
      );
    } else {
      setMatchedPackagingHint(null);
    }
  }

  function openUnknownItemForm(barcodeOrQuery: string) {
    const clean = barcodeOrQuery.trim();
    const looksLikeBarcode = /^[A-Za-z0-9_-]{4,}$/.test(clean) && !/\s/.test(clean);
    setPendingBarcode(clean);
    setPendingName(looksLikeBarcode ? "" : clean);
    setPendingPrice("");
    setPendingSupplier("");
    setPendingCategory("");
    setPendingAccountNo("");
    setPendingUnitName("قطعة");
    setPendingQtyText(String(parsedEntryQty > 0 ? parsedEntryQty : 1));
    setPendingPhotoUrl("");
    setPendingPhotoBarcodeUrl("");
    setShowPendingForm(true);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedTableSearch(tableSearchQuery);
      setScanPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [tableSearchQuery]);

  const refreshOfflineQueue = useCallback(() => {
    setOfflineQueue(getTaskOfflineQueue(task.id));
  }, [task.id]);

  const loadRecent = useCallback(
    async (explicitPage?: number) => {
      const targetPage = explicitPage ?? scanPage;
      setLoadingScans(true);
      try {
        const data = await api.getTaskScansPaginated(task.id, {
          page: targetPage,
          pageSize: scanPageSize,
          q: debouncedTableSearch,
          location: scanLocationFilter,
        });
        if (data && Array.isArray(data.records)) {
          setRecentScans(data.records);
          setScanMeta({
            page: data.page ?? 1,
            pageSize: data.pageSize ?? scanPageSize,
            totalPages: data.totalPages ?? 1,
            filteredCount: data.filteredCount ?? data.records.length,
            filteredQtyInUnit: data.filteredQtyInUnit ?? 0,
            filteredQtyInBaseUnits: data.filteredQtyInBaseUnits ?? 0,
            totalCount: data.totalCount ?? data.records.length,
            totalQtyInUnit: data.totalQtyInUnit ?? 0,
            totalQtyInBaseUnits: data.totalQtyInBaseUnits ?? 0,
          });
          if (data.page && data.page !== targetPage) {
            setScanPage(data.page);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingScans(false);
      }
    },
    [task.id, scanPage, scanPageSize, debouncedTableSearch, scanLocationFilter]
  );

  const loadSummary = useCallback(async () => {
    try {
      const data = await api.getTaskSummary(task.id);
      if (data && typeof data === "object") {
        setTaskSummary(data);
      }
    } catch {
      // ignore summary fetch failures while offline
    }
  }, [task.id]);

  const syncQueuedScans = useCallback(async () => {
    const queue = getTaskOfflineQueue(task.id);
    if (queue.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    setSyncingOffline(true);
    try {
      const payload = queue.map((q) => ({
        taskId: q.taskId,
        itemId: q.itemId,
        barcodeScanned: q.barcodeScanned,
        locationLabel: q.locationLabel,
        unitName: q.unitName,
        qtyInUnit: q.qtyInUnit,
        qtyPerUnit: q.qtyPerUnit,
        condition: q.condition,
        photoUrl: q.photoUrl,
        notes: q.notes,
        deviceTimestamp: q.deviceTimestamp,
      }));
      await api.syncScans(payload);
      removeSyncedFromOfflineQueue(queue.map((q) => q.localId));
      refreshOfflineQueue();
      if (scanPage !== 1) {
        setScanPage(1);
      } else {
        await loadRecent(1);
      }
      void loadSummary();
      onScanDone();
      setMessage({
        type: "success",
        text: `تمت مزامنة ${queue.length} قراءة محفوظة محلياً مع الخادم بنجاح.`,
      });
    } catch (err: any) {
      setMessage({
        type: "error",
        text: "تعذر مزامنة القراءات المحفوظة حالياً: " + (err?.message || ""),
      });
    } finally {
      setSyncingOffline(false);
    }
  }, [task.id, refreshOfflineQueue, loadRecent, loadSummary, onScanDone, scanPage]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    refreshOfflineQueue();
    // Preload item catalog (including packaging barcodes) for offline search & scanning
    api.listItems().then((list) => cacheItemsForOffline(list)).catch(() => {});
  }, [task.id, refreshOfflineQueue]);

  useEffect(() => {
    const handleOnline = () => {
      syncQueuedScans();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [syncQueuedScans]);

  // Search by query (barcode, packaging barcode, or name) with offline fallback
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      setSelectedItem(null);
      setMatchedPackagingHint(null);
      setSelectedBarcodeScanned("");
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        let results: any[] = [];
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          results = searchCachedItems(q);
        } else {
          try {
            const res = await api.searchItems(q);
            results = Array.isArray(res) ? res : [];
          } catch {
            results = searchCachedItems(q);
          }
        }
        setSearchResults(results);
        if (results.length === 1) {
          const hit = results[0];
          const exactPrimary = hit.barcode === q;
          const exactPack = hit.matchedUnit?.barcode === q || hit.units?.some((u: any) => u.barcode === q);
          if (exactPrimary || exactPack) {
            applySelectedItem(hit, q);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  async function resolveItemForQuery(cleanQuery: string): Promise<{
    item: any;
    unitName: string;
    qtyPerUnit: number;
    barcodeScanned: string;
  } | null> {
    if (selectedItem) {
      return {
        item: selectedItem,
        unitName: selectedUnitName || selectedItem.units?.[0]?.unitName || "قطعة",
        qtyPerUnit: Number(selectedQtyPerUnit || selectedItem.units?.[0]?.qtyPerUnit || 1),
        barcodeScanned: selectedBarcodeScanned || selectedItem.barcode,
      };
    }

    let targetItem: any = null;
    const exactFromDropdown = searchResults.find(
      (it: any) =>
        it.barcode === cleanQuery ||
        it.matchedUnit?.barcode === cleanQuery ||
        it.units?.some((u: any) => u.barcode === cleanQuery)
    );
    if (exactFromDropdown) {
      targetItem = exactFromDropdown;
    } else if (typeof navigator !== "undefined" && !navigator.onLine) {
      targetItem = lookupCachedBarcode(cleanQuery) || searchResults[0] || null;
    } else {
      try {
        targetItem = await api.getBarcodeItem(cleanQuery);
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        if (!msg.includes("not found") && !msg.includes("404")) {
          targetItem = lookupCachedBarcode(cleanQuery);
        } else {
          targetItem = null;
        }
      }
    }

    if (!targetItem) return null;

    const matchedUnit =
      targetItem.matchedUnit ||
      targetItem.units?.find((u: any) => u.barcode && u.barcode === cleanQuery) ||
      null;
    const baseUnit = targetItem.units?.find((u: any) => u.isBase) || targetItem.units?.[0];
    const chosen = matchedUnit || baseUnit;
    return {
      item: targetItem,
      unitName: chosen?.unitName || "قطعة",
      qtyPerUnit: Number(chosen?.qtyPerUnit) || 1,
      barcodeScanned: matchedUnit?.barcode || targetItem.barcode || cleanQuery,
    };
  }

  async function lookupBarcodeDirectly(cleanCode: string): Promise<any | null> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return lookupCachedBarcode(cleanCode);
    }
    try {
      return await api.getBarcodeItem(cleanCode);
    } catch (err: any) {
      const msg = String(err?.message || "").toLowerCase();
      if (!msg.includes("not found") && !msg.includes("404")) {
        return lookupCachedBarcode(cleanCode);
      }
      return null;
    }
  }

  async function handleCameraBarcodeDetected(barcode: string) {
    const clean = barcode.trim();
    if (!clean) return { found: false };
    if (selectedItem && selectedBarcodeScanned === clean && entryQtyText.trim() !== "1") {
      return {
        found: true,
        name: selectedItem.name,
        unitSummary: selectedQtyPerUnit > 1 ? `${selectedUnitName} (${selectedQtyPerUnit})` : selectedUnitName,
      };
    }

    const item = await lookupBarcodeDirectly(clean);
    if (!item) {
      return { found: false };
    }

    setMessage(null);
    setQuery(clean);
    applySelectedItem(item, clean);
    setSearchResults([]);
    focusAndSelectQty();

    const matched =
      item.matchedUnit ||
      item.units?.find((u: any) => u.barcode && u.barcode === clean) ||
      item.units?.find((u: any) => u.isBase) ||
      item.units?.[0];
    const uName = matched?.unitName || "قطعة";
    const uQty = Number(matched?.qtyPerUnit) || 1;
    return {
      found: true,
      name: item.name,
      unitSummary: uQty > 1 ? `${uName} (${uQty})` : uName,
    };
  }

  function handleSelectUnitOption(unit: any) {
    if (!unit) return;
    setSelectedUnitName(unit.unitName);
    setSelectedQtyPerUnit(Number(unit.qtyPerUnit) || 1);
    if (unit.barcode) {
      setSelectedBarcodeScanned(unit.barcode);
    } else if (selectedItem?.barcode) {
      setSelectedBarcodeScanned(selectedItem.barcode);
    }
    setMatchedPackagingHint(
      Number(unit.qtyPerUnit) > 1
        ? `الوحدة المختارة: ${unit.unitName} (${unit.qtyPerUnit} من الوحدة الأساسية)`
        : null
    );
  }

  async function handleBarcodeInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || !focusQtyAfterScan) return;
    const cleanQuery = query.trim();
    if (!cleanQuery) return;
    e.preventDefault();
    if (resolvingBarcode || savingScan) return;

    setMessage(null);
    setResolvingBarcode(true);
    try {
      const resolved = await resolveItemForQuery(cleanQuery);
      if (!resolved) {
        playErrorBeep();
        openUnknownItemForm(cleanQuery);
        return;
      }
      applySelectedItem(resolved.item, cleanQuery);
      setSearchResults([]);
      focusAndSelectQty();
    } catch (err: any) {
      setMessage({ type: "error", text: "تعذر البحث عن الباركود: " + (err?.message || "") });
    } finally {
      setResolvingBarcode(false);
    }
  }

  // Handle Enter key for fast scanning or name entry
  async function handleFormSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const cleanQuery = query.trim();
    if (!cleanQuery || savingScan || resolvingBarcode) return;

    if (parsedEntryQty <= 0) {
      setMessage({ type: "error", text: "يرجى إدخال كمية أو معادلة حسابية صالحة أكبر من صفر (مثل 6*24)." });
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
      return;
    }

    setMessage(null);
    setSavingScan(true);

    try {
      const resolved = await resolveItemForQuery(cleanQuery);
      if (!resolved) {
        playErrorBeep();
        openUnknownItemForm(cleanQuery);
        setSavingScan(false);
        return;
      }

      const targetItem = resolved.item;
      const unitName = resolved.unitName;
      const qtyPerUnit = resolved.qtyPerUnit;
      const locationLabel = activeLocation || assignedTaskShelves[0] || "رف 1";

      const scanPayload = {
        taskId: task.id,
        itemId: targetItem.id,
        itemName: targetItem.name,
        barcodeScanned: resolved.barcodeScanned || targetItem.barcode,
        locationLabel,
        unitName,
        qtyInUnit: parsedEntryQty,
        qtyPerUnit,
        condition,
        photoUrl: photoUrl.trim() || undefined,
        notes: notes.trim() || undefined,
        deviceTimestamp: new Date().toISOString(),
      };

      const isOfflineNow = typeof navigator !== "undefined" && !navigator.onLine;
      let savedOffline = false;

      if (isOfflineNow) {
        enqueueOfflineScan(scanPayload);
        refreshOfflineQueue();
        savedOffline = true;
      } else {
        try {
          await api.recordScan(scanPayload);
        } catch (err: any) {
          // If network failure (not 4xx validation error), queue offline automatically
          const msg = String(err?.message || "").toLowerCase();
          const isClientError = msg.includes("400") || msg.includes("403") || msg.includes("404");
          if (isClientError) throw err;
          enqueueOfflineScan(scanPayload);
          refreshOfflineQueue();
          savedOffline = true;
        }
      }

      playSuccessBeep();

      setMessage({
        type: "success",
        text: savedOffline
          ? `تم حفظ قراءة (${targetItem.name}) محلياً لعدم توفر اتصال — ستتم المزامنة تلقائياً`
          : `تمت إضافة: ${targetItem.name} (${parsedEntryQty} ${unitName}${qtyPerUnit > 1 ? ` = ${parsedEntryQty * qtyPerUnit} أساسية` : ""}) في [${locationLabel}]`,
      });

      setQuery("");
      setSearchResults([]);
      setSelectedItem(null);
      setSelectedBarcodeScanned("");
      setMatchedPackagingHint(null);
      setEntryQtyText("1");
      setPhotoUrl("");
      setNotes("");
      if (!savedOffline) {
        if (scanPage !== 1) {
          setScanPage(1);
        } else {
          void loadRecent(1);
        }
        void loadSummary();
        onScanDone();
      }

      setTimeout(() => inputRef.current?.focus(), 60);
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل حفظ قراءة الجرد: " + (err.message || "") });
    } finally {
      setSavingScan(false);
    }
  }

  async function handlePendingPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingPhotoUrl(compressed);
    } catch {
      setMessage({ type: "error", text: "تعذر معالجة صورة المادة المختارة" });
    } finally {
      e.target.value = "";
    }
  }

  async function handlePendingBarcodePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingPhotoBarcodeUrl(compressed);
    } catch {
      setMessage({ type: "error", text: "تعذر معالجة صورة الباركود المختارة" });
    } finally {
      e.target.value = "";
    }
  }

  // Submit pending unknown item with name, price, product photo, barcode photo, and optional details
  async function handleSavePending(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingPhotoUrl) {
      setMessage({ type: "error", text: "يرجى التقاط أو رفع صورة للمادة قبل الإرسال." });
      return;
    }
    if (!pendingPhotoBarcodeUrl) {
      setMessage({ type: "error", text: "يرجى التقاط أو رفع صورة واضحة للباركود قبل الإرسال." });
      return;
    }
    const parsedPrice = pendingPrice.trim() === "" ? NaN : Number(pendingPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setMessage({ type: "error", text: "يرجى إدخال سعر صالح للمادة." });
      return;
    }

    const qtyValue = parsedPendingQty && parsedPendingQty > 0 ? parsedPendingQty : 0;
    if (qtyValue <= 0) {
      setMessage({ type: "error", text: "يرجى إدخال كمية أو معادلة صالحة أكبر من صفر للمادة." });
      return;
    }

    setSavingScan(true);
    try {
      await api.reportPendingItem({
        taskId: task.id,
        barcode: pendingBarcode.trim(),
        name: pendingName.trim(),
        price: parsedPrice,
        supplier: pendingSupplier.trim() || undefined,
        category: pendingCategory.trim() || undefined,
        accountNo: pendingAccountNo.trim() || undefined,
        unitName: pendingUnitName.trim() || "قطعة",
        quantity: qtyValue,
        location: activeLocation,
        photoProductUrl: pendingPhotoUrl,
        photoBarcodeUrl: pendingPhotoBarcodeUrl,
      });

      setMessage({
        type: "success",
        text: `تم إرسال المادة (${pendingName}) بالسعر وصورتي المنتج والباركود للمراجعة والاعتماد.`,
      });

      setShowPendingForm(false);
      setQuery("");
      setPendingBarcode("");
      setPendingName("");
      setPendingPrice("");
      setPendingSupplier("");
      setPendingCategory("");
      setPendingAccountNo("");
      setPendingUnitName("قطعة");
      setPendingQtyText("1");
      setPendingPhotoUrl("");
      setPendingPhotoBarcodeUrl("");
      loadRecent();
      void loadSummary();
      onScanDone();
      setTimeout(() => inputRef.current?.focus(), 100);
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل الإرسال: " + (err.message || "") });
    } finally {
      setSavingScan(false);
    }
  }

  // Quick increment / decrement quantity
  async function handleAdjustQty(sc: any, delta: number) {
    const newQty = sc.qtyInUnit + delta;
    if (newQty <= 0) {
      setRecordToDelete(sc);
      return;
    }
    try {
      await api.updateScanRecord(sc.id, { qtyInUnit: newQty });
      loadRecent();
      void loadSummary();
      onScanDone();
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل التحديث: " + (err.message || "") });
    }
  }

  // Delete scan with in-app confirmation (iframe-safe, no window.confirm)
  function requestDeleteScan(sc: any) {
    setRecordToDelete(sc);
  }

  async function confirmDeleteScan() {
    if (!recordToDelete) return;
    setDeletingRecord(true);
    try {
      await api.deleteScanRecord(recordToDelete.id);
      setMessage({
        type: "success",
        text: `🗑️ تم حذف قراءة (${recordToDelete.item?.name || recordToDelete.barcodeScanned || "الصنف"}) من الجرد بنجاح!`,
      });
      setRecordToDelete(null);
      if (editingScan?.id === recordToDelete.id) {
        setEditingScan(null);
      }
      loadRecent();
      void loadSummary();
      onScanDone();
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل الحذف: " + (err.message || "") });
    } finally {
      setDeletingRecord(false);
    }
  }

  // Open full edit modal
  function openEditModal(sc: any) {
    const derivedQtyPerUnit =
      sc.qtyInBaseUnits && sc.qtyInUnit && Number(sc.qtyInUnit) > 0
        ? Number(sc.qtyInBaseUnits) / Number(sc.qtyInUnit)
        : Number(sc.item?.units?.find((u: any) => u.unitName === sc.unitName)?.qtyPerUnit || 1);
    setEditingScan(sc);
    setEditLocation(sc.locationLabel || sc.location || assignedTaskShelves[0] || "رف 1");
    setEditQtyText(String(sc.qtyInUnit ?? 1));
    setEditUnitName(sc.unitName || sc.item?.units?.[0]?.unitName || "قطعة");
    setEditQtyPerUnit(derivedQtyPerUnit || 1);
    setEditCondition(sc.condition || "NORMAL");
    setEditPhotoUrl(sc.photoUrl || "");
    setEditNotes(sc.notes || "");
  }

  // Save full edit modal
  async function handleSaveFullEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingScan) return;
    if (parsedEditQty === null || parsedEditQty <= 0) {
      setMessage({ type: "error", text: "يرجى إدخال كمية أو معادلة حسابية صالحة أكبر من صفر (مثل 6*24)." });
      return;
    }
    setSavingEdit(true);
    try {
      await api.updateScanRecord(editingScan.id, {
        qtyInUnit: parsedEditQty,
        unitName: editUnitName,
        qtyPerUnit: editQtyPerUnit,
        locationLabel: editLocation,
        condition: editCondition,
        photoUrl: editPhotoUrl.trim() || undefined,
        notes: editNotes.trim() || undefined,
      });

      setMessage({ type: "success", text: `✅ تم تعديل بيانات قراءة الصنف (${editingScan.item?.name || "الصنف"}) بنجاح!` });
      setEditingScan(null);
      loadRecent();
      void loadSummary();
      onScanDone();
      setTimeout(() => inputRef.current?.focus(), 100);
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل التعديل: " + (err.message || "") });
    } finally {
      setSavingEdit(false);
    }
  }

  // Handle Finish Audit Temporarily
  async function handleFinishTemporarily() {
    setSubmittingTask(true);
    try {
      await api.updateTaskStatus(task.id, "IN_PROGRESS");
      onScanDone();
      onClose();
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل الحفظ المؤقت: " + (err.message || "") });
    } finally {
      setSubmittingTask(false);
    }
  }

  // Handle Confirm Final Audit Submission to Management
  async function handleConfirmSubmitFinalAudit() {
    setSubmittingTask(true);
    try {
      await api.updateTaskStatus(task.id, "PENDING_REVIEW");
      setShowFinalSubmitConfirmModal(false);
      onScanDone();
      onClose();
    } catch (err: any) {
      setMessage({ type: "error", text: "فشل رفع الجرد للإدارة: " + (err.message || "") });
    } finally {
      setSubmittingTask(false);
    }
  }

  // Main Photo Upload Handler (compressed before upload)
  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhotoUrl(compressed);
    } catch {
      setMessage({ type: "error", text: "تعذر ضغط الصورة المرفقة" });
    } finally {
      e.target.value = "";
    }
  }

  // Edit Modal Photo Upload Handler (compressed before upload)
  async function handleEditPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setEditPhotoUrl(compressed);
    } catch {
      setMessage({ type: "error", text: "تعذر ضغط الصورة المرفقة" });
    } finally {
      e.target.value = "";
    }
  }

  // State for collapsible warehouse/shelf bar on mobile
  const [showLocationDetails, setShowLocationDetails] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-paper flex flex-col h-screen w-screen overflow-hidden text-right" dir="rtl">
      {/* Top Header: Task info & Collapsible Warehouse/Shelf display */}
      <div className="bg-ink text-paper px-4 md:px-6 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shadow-md shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="bg-signal text-paper px-2.5 py-0.5 rounded-sm text-xs font-mono font-bold">
            {task.taskNumber}
          </div>
          <div>
            <h2 className="font-display font-bold text-base md:text-lg text-white leading-tight">تنفيذ الجرد الفعلي</h2>
            <div className="text-[11px] text-white/80 flex items-center gap-1 mt-0.5">
              <span>📍 الرف الحالي:</span>
              <strong className="text-signal bg-white/10 px-1.5 py-0.2 rounded font-mono">{activeLocation}</strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              setScannerFeedbackEnabled(next);
            }}
            className={`text-xs px-2.5 py-1.5 rounded-sm flex items-center gap-1 font-semibold border cursor-pointer transition-colors ${
              soundEnabled
                ? "bg-white/10 hover:bg-white/20 text-white border-white/15"
                : "bg-warn/20 hover:bg-warn/30 text-white border-warn/40"
            }`}
            title={soundEnabled ? "كتم صوت واهتزاز المسح" : "تفعيل صوت واهتزاز المسح"}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? "الصوت مفعّل" : "صامت"}</span>
          </button>

          {/* Toggle Warehouse & Shelf details button (Especially useful for mobile) */}
          <button
            type="button"
            onClick={() => setShowLocationDetails((v) => !v)}
            className="bg-white/10 hover:bg-white/20 text-white text-xs px-2.5 py-1.5 rounded-sm flex items-center gap-1 font-semibold border border-white/15 cursor-pointer"
          >
            <span>🏢 المستودع والرف</span>
            <span>{showLocationDetails ? "▲" : "▼"}</span>
          </button>

          <button
            onClick={onClose}
            className="bg-white/10 hover:bg-white/20 text-white font-bold px-3 py-1.5 rounded-sm text-xs md:text-sm transition-colors cursor-pointer"
          >
            إغلاق ✕
          </button>
        </div>

        {/* Collapsible Location & Shelf Details Panel */}
        {showLocationDetails && (
          <div className="w-full bg-white/10 p-2.5 rounded-sm border border-white/15 mt-1 flex flex-wrap items-center justify-between gap-3 text-xs animate-fade-in">
            <div className="flex items-center gap-2">
              <span className="text-white/70 font-semibold">🏢 المستودع المسند:</span>
              <span className="bg-ink border border-white/30 text-white rounded-xs px-2 py-0.5 font-bold">
                {assignedWarehouseName}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-white/70 font-semibold">📍 الرف / الموقع:</span>
              <select
                className="bg-ink border border-white/30 text-white rounded-xs px-2 py-1 font-bold focus:border-signal cursor-pointer"
                value={activeLocation}
                onChange={(e) => setActiveLocation(e.target.value)}
              >
                {assignedTaskShelves.map((loc) => (
                  <option key={loc} value={loc}>📍 {loc}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Live Audit Progress Strip */}
      {taskSummary && taskSummary.totalScopedItems > 0 && (
        <div className="bg-white border-b border-graphite/15 px-4 md:px-6 py-2 shrink-0">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="font-sans font-semibold text-ink">
                تقدم الجرد: {taskSummary.countedScopedItems.toLocaleString("en-US")} / {taskSummary.totalScopedItems.toLocaleString("en-US")} صنف
              </span>
              <span className="font-bold text-signal">{taskSummary.progressPct}%</span>
              {taskSummary.unscannedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCounterTab("unscanned")}
                  className="font-sans text-warn hover:underline font-semibold cursor-pointer"
                >
                  متبقي {taskSummary.unscannedCount.toLocaleString("en-US")} صنف
                </button>
              )}
            </div>
            <div className="w-full sm:w-56 h-2 bg-graphite/10 rounded-xs overflow-hidden">
              <div
                className={`h-full transition-all ${
                  task.status === "NEEDS_RECOUNT"
                    ? "bg-warn"
                    : taskSummary.progressPct >= 100
                    ? "bg-good"
                    : "bg-signal"
                }`}
                style={{ width: `${taskSummary.progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Body */}
      <div className="flex-1 overflow-y-auto p-3 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
        {offlineQueue.length > 0 && (
          <div className="bg-signal/10 border border-signal/30 rounded-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-ink">
              <WifiOff className="w-4 h-4 text-signal shrink-0" />
              <span>توجد {offlineQueue.length} قراءة محفوظة محلياً على هذا الجهاز بانتظار المزامنة مع الخادم.</span>
            </div>
            <button
              type="button"
              onClick={syncQueuedScans}
              disabled={syncingOffline}
              className="bg-signal hover:bg-ink text-paper px-3 py-1.5 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{syncingOffline ? "جارٍ المزامنة..." : "مزامنة القراءات الآن"}</span>
            </button>
          </div>
        )}

        {message && (
          <div
            className={`p-2.5 rounded-sm text-xs font-bold flex items-center justify-between shadow-xs ${
              message.type === "success"
                ? "bg-good/15 text-good border border-good/30"
                : "bg-warn/15 text-warn border border-warn/30"
            }`}
          >
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="font-bold opacity-60 hover:opacity-100">✕</button>
          </div>
        )}

        {/* Fast Ergonomic Scan & Search Entry Section (Compact layout for mobile) */}
        <div className="bg-white p-3 md:p-5 rounded-sm border border-graphite/20 shadow-md">
          <form onSubmit={handleFormSubmit} className="space-y-2.5">
            {/* Scanner Mode Toggle: Move to Quantity (1) vs Instant Save */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-graphite/10">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={focusQtyAfterScan}
                  onChange={(e) => toggleFocusQtyAfterScan(e.target.checked)}
                  className="w-4 h-4 rounded-xs accent-signal cursor-pointer"
                />
                <span>الانتقال لخانة الكمية (1) بعد إدخال الباركود ثم Enter للتخزين</span>
              </label>
              {focusQtyAfterScan && (
                <span className="text-[11px] font-medium text-signal">
                  {resolvingBarcode ? "جارٍ قراءة الصنف..." : "امسح الباركود ↵ عدّل الكمية ↵ تخزين"}
                </span>
              )}
            </div>

            {/* Primary Entry Row: Barcode & Camera Scan & Immediate Save Button */}
            <div className="flex items-stretch gap-1.5 md:gap-2">
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  autoFocus
                  placeholder="امسح الباركود أو باركود التعبئة أو اكتب اسم المادة..."
                  className="w-full border-2 border-graphite/30 rounded-sm px-2.5 py-1.5 md:px-3 md:py-2 text-xs md:text-base font-mono font-bold focus:border-signal focus:outline-none bg-paper/30"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (selectedItem) {
                      setSelectedItem(null);
                      setMatchedPackagingHint(null);
                      setSelectedBarcodeScanned("");
                    }
                  }}
                  onKeyDown={handleBarcodeInputKeyDown}
                />

                {/* Autocomplete Dropdown Menu */}
                {query.trim().length > 0 && searchResults.length > 0 && !selectedItem && (
                  <div className="absolute right-0 left-0 mt-1 bg-white border border-graphite/20 rounded-sm shadow-xl z-30 max-h-56 overflow-y-auto divide-y divide-graphite/10">
                    {searchResults.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          setQuery(item.name);
                          applySelectedItem(item, query.trim());
                          setSearchResults([]);
                          if (focusQtyAfterScan) {
                            focusAndSelectQty();
                          }
                        }}
                        className="p-2.5 hover:bg-signal/5 cursor-pointer flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-ink text-xs md:text-sm">{item.name}</div>
                          <div className="text-graphite/60 font-mono text-[11px] mt-0.5 flex flex-wrap gap-2">
                            <span>الباركود: {item.barcode}</span>
                            {item.matchedUnit && (
                              <span className="text-signal font-bold">
                                · وحدة تعبئة: {item.matchedUnit.unitName} ({item.matchedUnit.qtyPerUnit})
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="bg-signal text-paper px-2 py-0.5 rounded text-[10px] font-bold">
                          اختر ↵
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Camera Scanner Toggle Button */}
              <button
                type="button"
                onClick={() => setShowCameraScanner((v) => !v)}
                className={`px-2.5 md:px-3 py-1.5 rounded-sm text-xs font-bold transition-colors flex items-center justify-center gap-1 shrink-0 cursor-pointer shadow-xs border ${
                  showCameraScanner
                    ? "bg-signal text-paper border-signal"
                    : "bg-ink hover:bg-signal text-paper border-white/20"
                }`}
                title="تشغيل أو إخفاء ماسح الكاميرا المدمج"
              >
                <span>📷</span>
                <span className="hidden sm:inline">{showCameraScanner ? "إخفاء الكاميرا" : "كاميرا"}</span>
              </button>

              {/* Immediate Save Button right next to search for no scrolling */}
              <button
                type="submit"
                disabled={savingScan || resolvingBarcode || !query.trim()}
                className="bg-signal text-paper px-3 md:px-8 py-1.5 rounded-sm text-xs md:text-base font-bold hover:bg-ink transition-colors disabled:opacity-40 cursor-pointer shadow-md flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>💾</span>
                <span>{savingScan ? "جارٍ..." : "تخزين ↵"}</span>
              </button>
            </div>

            {/* Compact Inline Camera Barcode Scanner (does NOT cover the screen) */}
            {showCameraScanner && (
              <CameraScanner
                taskId={task.id}
                activeShelf={activeLocation || assignedTaskShelves[0] || "رف 1"}
                assignedWarehouseName={assignedWarehouseName}
                autoSave={cameraAutoSave}
                onToggleAutoSave={setCameraAutoSave}
                onBarcodeDetected={handleCameraBarcodeDetected}
                onScanDone={() => {
                  if (scanPage !== 1) {
                    setScanPage(1);
                  } else {
                    void loadRecent(1);
                  }
                  void loadSummary();
                  refreshOfflineQueue();
                  onScanDone();
                }}
                onUnknownBarcode={(barcode) => {
                  setShowCameraScanner(false);
                  openUnknownItemForm(barcode);
                }}
                onClose={() => setShowCameraScanner(false)}
              />
            )}

            {/* Secondary Compact Row: Quantity (supports equations like 6*24), Unit, Condition, Notes, Photo */}
            <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-xs items-end">
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="block text-[10px] font-bold text-graphite/70">الكمية (أو معادلة)</label>
                  {hasEntryEquation && (
                    <span
                      className={`text-[10px] font-mono font-bold px-1 rounded-xs ${
                        entryQtyEval !== null && entryQtyEval > 0
                          ? "bg-good/15 text-good"
                          : "bg-warn/15 text-warn"
                      }`}
                    >
                      {entryQtyEval !== null && entryQtyEval > 0 ? `= ${entryQtyEval}` : "…"}
                    </span>
                  )}
                </div>
                <input
                  ref={qtyInputRef}
                  type="text"
                  inputMode="text"
                  dir="ltr"
                  enterKeyHint="done"
                  placeholder="1 أو 6*24"
                  required
                  className={`w-full border rounded-sm px-2 py-1 text-sm font-mono font-bold text-signal text-center focus:border-signal focus:outline-none bg-white ${
                    entryQtyText.trim() !== "" && (entryQtyEval === null || entryQtyEval <= 0)
                      ? "border-warn ring-1 ring-warn/30"
                      : focusQtyAfterScan && selectedItem
                      ? "border-signal ring-2 ring-signal/25"
                      : "border-graphite/30"
                  }`}
                  value={entryQtyText}
                  onFocus={(e) => {
                    const el = e.currentTarget;
                    requestAnimationFrame(() => el.select());
                  }}
                  onChange={(e) => setEntryQtyText(normalizeNumericExpressionInput(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleFormSubmit(e);
                    }
                  }}
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">الوحدة</label>
                <select
                  className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs font-bold focus:border-signal bg-white"
                  value={selectedUnitName}
                  onChange={(e) => {
                    const u = selectedItem?.units?.find((x: any) => x.unitName === e.target.value);
                    if (u) {
                      handleSelectUnitOption(u);
                    } else {
                      setSelectedUnitName(e.target.value);
                    }
                  }}
                >
                  {selectedItem?.units?.map((u: any) => (
                    <option key={u.id || u.unitName} value={u.unitName}>
                      {u.unitName} ({u.qtyPerUnit})
                    </option>
                  ))}
                  {(!selectedItem || !selectedItem.units?.length) && (
                    <option value="قطعة">قطعة (1)</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">الحالة</label>
                <select
                  className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs font-bold focus:border-signal bg-white"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as any)}
                >
                  <option value="NORMAL">سليم ✓</option>
                  <option value="DAMAGED">تالف ⚠️</option>
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظة على الصنف أو العبوة..."
                  className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs bg-white focus:border-signal focus:outline-none"
                />
              </div>

              <div className="col-span-1 flex items-end gap-1.5">
                <label className="flex-1 bg-graphite/10 hover:bg-graphite/20 text-ink px-2 py-1 rounded cursor-pointer font-bold text-[11px] flex items-center justify-center gap-1 border border-graphite/20">
                  📷 <span className="truncate">{photoUrl ? "تغيير ✓" : "صورة"}</span>
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoPreview({
                        items: [
                          {
                            url: photoUrl,
                            title: selectedItem?.name || query || "صورة مرفقة",
                            barcode: selectedItem?.barcode,
                          },
                        ],
                        initialIndex: 0,
                      })
                    }
                    className="w-8 h-8 rounded-sm border border-signal/40 overflow-hidden shrink-0 cursor-pointer hover:opacity-85"
                    title="معاينة الصورة المرفقة"
                  >
                    <img src={photoUrl} alt="معاينة" className="w-full h-full object-cover" />
                  </button>
                )}
              </div>
            </div>

            {selectedItem && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-good/10 text-good px-2.5 py-1.5 rounded border border-good/20 text-xs font-bold">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>تم اختيار: {selectedItem.name} ({selectedBarcodeScanned || selectedItem.barcode})</span>
                    {(selectedQtyPerUnit > 1 || hasEntryEquation) && (
                      <span className="bg-white/85 text-ink px-2 py-0.5 rounded-xs font-mono text-[11px]">
                        {hasEntryEquation && entryQtyEval !== null && entryQtyEval > 0
                          ? `الكمية: ${entryQtyEval} ${selectedUnitName}`
                          : `${parsedEntryQty || 1} ${selectedUnitName}`}
                        {selectedQtyPerUnit > 1
                          ? ` = ${((parsedEntryQty || 1) * Number(selectedQtyPerUnit || 1)).toLocaleString("en-US")} بالوحدة الأساسية`
                          : ""}
                      </span>
                    )}
                    {matchedPackagingHint && (
                      <span className="text-signal font-semibold text-[11px]">{matchedPackagingHint}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItem(null);
                      setMatchedPackagingHint(null);
                      setSelectedBarcodeScanned("");
                    }}
                    className="text-graphite/60 hover:text-ink font-normal cursor-pointer"
                  >
                    تغيير
                  </button>
                </div>

                {/* Duplicate-scan / previously-counted context */}
                {(() => {
                  const prev = taskSummary?.consolidated?.find(
                    (c: any) =>
                      (c.itemId && c.itemId === selectedItem.id) ||
                      c.barcode === selectedItem.barcode
                  );
                  if (!prev) return null;
                  const shelfMatch = prev.locationsBreakdown?.find(
                    (lb: any) => lb.location === activeLocation
                  );
                  return (
                    <div className="bg-signal/8 border border-signal/25 text-ink px-2.5 py-1.5 rounded-sm text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        تنبيه تكرار: تم جرد <strong className="font-mono text-signal">{Number(prev.totalQtyInBaseUnits).toLocaleString("en-US")}</strong> بالوحدة الأساسية مسبقاً ({prev.scanCount} حركة
                        {shelfMatch ? `، منها ${Number(shelfMatch.qty).toLocaleString("en-US")} على ${activeLocation}` : ""}).
                      </span>
                      <span className="text-graphite/65">الإضافة الجديدة ستُجمع إلى الرصيد الحالي</span>
                    </div>
                  );
                })()}

                {/* Quick 1-tap unit switchers when item defines multiple units (e.g. عبوة vs صندوق) */}
                {Array.isArray(selectedItem.units) && selectedItem.units.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-graphite/65 font-semibold">تبديل الوحدة السريع:</span>
                    {selectedItem.units.map((u: any) => {
                      const active = selectedUnitName === u.unitName;
                      return (
                        <button
                          key={u.id || u.unitName}
                          type="button"
                          onClick={() => handleSelectUnitOption(u)}
                          className={`px-2 py-0.5 rounded-sm border font-semibold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                            active
                              ? "bg-signal text-paper border-signal"
                              : "bg-canvas text-ink border-graphite/20 hover:border-signal"
                          }`}
                        >
                          <span>{u.unitName}</span>
                          <span className="font-mono text-[10px] opacity-85">({u.qtyPerUnit})</span>
                          {u.barcode && (
                            <span className="font-mono text-[10px] opacity-75">· {u.barcode}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </form>
        </div>

        {/* Modal for reporting unknown barcode item with product photo + barcode photo + name + price */}
        {showPendingForm && (
          <div className="fixed inset-0 bg-ink/70 backdrop-blur-xs z-[90] flex items-center justify-center p-3">
            <div className="bg-white rounded-md border border-warn/40 shadow-2xl max-w-xl w-full p-4 sm:p-5 space-y-3 max-h-[92vh] overflow-y-auto animate-fade-in text-right" dir="rtl">
              <div className="flex items-center justify-between border-b border-graphite/15 pb-2">
                <h3 className="font-bold text-warn text-xs md:text-sm flex items-center gap-1.5">
                  <span>إضافة مادة غير مسجّلة بالنظام</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPendingForm(false)}
                  className="text-graphite/50 hover:text-ink font-bold text-base cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-graphite/70 leading-relaxed font-medium">
                الباركود <span className="font-mono font-bold text-ink">{pendingBarcode}</span> غير موجود بالنظام. أدخل اسم المادة وسعرها والتقط صورة للمادة وصورة للباركود لإرسالها للمراجعة والاعتماد:
              </p>

              <form onSubmit={handleSavePending} className="space-y-3 text-xs">
                {/* Barcode, Name & Price */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">رقم الباركود *</label>
                    <input
                      type="text"
                      required
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 font-mono font-bold bg-graphite/5 text-ink text-xs"
                      value={pendingBarcode}
                      onChange={(e) => setPendingBarcode(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">اسم المادة *</label>
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="اسم المادة بالكامل..."
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 bg-white text-xs font-bold text-ink"
                      value={pendingName}
                      onChange={(e) => setPendingName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">السعر *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="0.00"
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 bg-white font-mono text-xs font-bold text-signal"
                      value={pendingPrice}
                      onChange={(e) => setPendingPrice(e.target.value)}
                    />
                  </div>
                </div>

                {/* Quantity & Unit & Supplier/Category */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <label className="block font-bold text-graphite/70">الكمية المجرودة *</label>
                      {hasPendingEquation && parsedPendingQty !== null && parsedPendingQty > 0 && (
                        <span className="text-[10px] font-mono font-bold text-good bg-good/15 px-1 rounded-xs">
                          = {parsedPendingQty}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="text"
                      dir="ltr"
                      placeholder="1 أو 6*24"
                      required
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 font-mono font-bold text-signal text-center bg-white text-xs"
                      value={pendingQtyText}
                      onChange={(e) => setPendingQtyText(normalizeNumericExpressionInput(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">الوحدة</label>
                    <select
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 bg-white text-xs font-bold"
                      value={pendingUnitName}
                      onChange={(e) => setPendingUnitName(e.target.value)}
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
                  </div>
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">المورد</label>
                    <input
                      type="text"
                      placeholder="اختياري..."
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 bg-white text-xs"
                      value={pendingSupplier}
                      onChange={(e) => setPendingSupplier(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-graphite/70 mb-0.5">المجموعة / الفئة</label>
                    <input
                      type="text"
                      placeholder="اختياري..."
                      className="w-full border border-graphite/30 rounded px-2.5 py-1.5 bg-white text-xs"
                      value={pendingCategory}
                      onChange={(e) => setPendingCategory(e.target.value)}
                    />
                  </div>
                </div>

                {/* Dual Photo Capture: Product Photo + Barcode Photo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Product Photo */}
                  <div className="border border-dashed border-graphite/30 p-2.5 rounded bg-graphite/5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-ink text-xs">1. صورة المادة *</label>
                      <label className="bg-ink hover:bg-signal text-paper px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors">
                        <span>{pendingPhotoUrl ? "تغيير 📷" : "التقاط / رفع 📷"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={handlePendingPhotoUpload}
                        />
                      </label>
                    </div>
                    {pendingPhotoUrl ? (
                      <div className="relative w-full h-28 rounded border border-graphite/20 overflow-hidden shadow-xs group">
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoPreview({
                              items: [
                                {
                                  url: pendingPhotoUrl,
                                  title: pendingName || "صورة المادة",
                                  barcode: pendingBarcode,
                                },
                              ],
                              initialIndex: 0,
                            })
                          }
                          className="w-full h-full cursor-pointer block"
                          title="تكبير صورة المادة"
                        >
                          <img src={pendingPhotoUrl} alt="صورة المادة" className="w-full h-full object-cover" />
                          <span className="absolute inset-0 bg-ink/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn className="w-5 h-5" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingPhotoUrl("")}
                          className="absolute top-1 left-1 bg-warn text-paper rounded-full w-5 h-5 flex items-center justify-center font-bold text-[10px] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-graphite/55 py-3 text-center">
                        التقط صورة واضحة للمنتج
                      </p>
                    )}
                  </div>

                  {/* Barcode Photo */}
                  <div className="border border-dashed border-graphite/30 p-2.5 rounded bg-graphite/5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-ink text-xs">2. صورة الباركود *</label>
                      <label className="bg-ink hover:bg-signal text-paper px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors">
                        <span>{pendingPhotoBarcodeUrl ? "تغيير 📷" : "التقاط / رفع 📷"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={handlePendingBarcodePhotoUpload}
                        />
                      </label>
                    </div>
                    {pendingPhotoBarcodeUrl ? (
                      <div className="relative w-full h-28 rounded border border-graphite/20 overflow-hidden shadow-xs group">
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoPreview({
                              items: [
                                {
                                  url: pendingPhotoBarcodeUrl,
                                  title: pendingName ? `باركود: ${pendingName}` : "صورة الباركود",
                                  barcode: pendingBarcode,
                                },
                              ],
                              initialIndex: 0,
                            })
                          }
                          className="w-full h-full cursor-pointer block"
                          title="تكبير صورة الباركود"
                        >
                          <img src={pendingPhotoBarcodeUrl} alt="صورة الباركود" className="w-full h-full object-cover" />
                          <span className="absolute inset-0 bg-ink/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn className="w-5 h-5" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingPhotoBarcodeUrl("")}
                          className="absolute top-1 left-1 bg-warn text-paper rounded-full w-5 h-5 flex items-center justify-center font-bold text-[10px] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-graphite/55 py-3 text-center">
                        التقط صورة واضحة لملصق الباركود
                      </p>
                    )}
                  </div>
                </div>

                {/* Submit Actions */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/15">
                  <button
                    type="button"
                    onClick={() => setShowPendingForm(false)}
                    className="px-3 py-1.5 rounded border border-graphite/30 font-bold text-graphite/70 hover:bg-graphite/10 cursor-pointer"
                  >
                    إلغاء ✕
                  </button>
                  <button
                    type="submit"
                    disabled={savingScan}
                    className="bg-warn text-paper px-5 py-1.5 rounded font-bold hover:bg-ink transition-colors cursor-pointer shadow-md flex items-center gap-1"
                  >
                    <span>{savingScan ? "جارٍ الإرسال..." : "إرسال المادة للمراجعة والاعتماد"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Audit Views: Segmented Tab Switcher (Movements / Consolidated / Unscanned / Recount) */}
        <div className="flex flex-wrap items-center gap-1 bg-white border border-graphite/20 p-1 rounded-sm w-fit">
          <button
            type="button"
            onClick={() => setCounterTab("movements")}
            className={`px-3 py-1.5 rounded-sm text-xs font-semibold cursor-pointer transition-colors ${
              counterTab === "movements" ? "bg-ink text-paper" : "text-graphite hover:text-ink"
            }`}
          >
            الحركات المنفذة ({scanMeta.totalCount.toLocaleString("en-US")})
          </button>
          <button
            type="button"
            onClick={() => setCounterTab("consolidated")}
            className={`px-3 py-1.5 rounded-sm text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              counterTab === "consolidated" ? "bg-ink text-paper" : "text-graphite hover:text-ink"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>ملخص حسب الصنف ({(taskSummary?.consolidated?.length ?? 0).toLocaleString("en-US")})</span>
          </button>
          <button
            type="button"
            onClick={() => setCounterTab("unscanned")}
            className={`px-3 py-1.5 rounded-sm text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              counterTab === "unscanned" ? "bg-ink text-paper" : "text-graphite hover:text-ink"
            }`}
          >
            <PackageX className="w-3.5 h-3.5" />
            <span>المتبقي لم يُجرد ({(taskSummary?.unscannedCount ?? 0).toLocaleString("en-US")})</span>
          </button>
          {(task.status === "NEEDS_RECOUNT" || (taskSummary?.recountItems?.length ?? 0) > 0) && (
            <button
              type="button"
              onClick={() => setCounterTab("recount")}
              className={`px-3 py-1.5 rounded-sm text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                counterTab === "recount" ? "bg-warn text-paper" : "text-warn hover:bg-warn/10"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>مطلوب إعادة عدها ({(taskSummary?.recountItems?.length ?? 0).toLocaleString("en-US")})</span>
            </button>
          )}
        </div>

        {/* Consolidated / Unscanned / Recount View */}
        {counterTab !== "movements" && (
          <div className="bg-white border border-graphite/20 rounded-sm shadow-md overflow-hidden">
            <div className="bg-graphite/5 px-4 py-2.5 border-b border-graphite/15 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-ink text-xs md:text-sm">
                {counterTab === "consolidated" && "ملخص إجمالي الكميات المجرودة لكل صنف"}
                {counterTab === "unscanned" && "الأصناف المتبقية ضمن نطاق المهمة (لم تُجرد بعد)"}
                {counterTab === "recount" && "أصناف تتجاوز نسبة التفاوت — مطلوب إعادة عدها والتحقق منها"}
              </h3>
              <input
                type="text"
                placeholder="تصفية بالاسم أو الباركود..."
                value={tableSearchQuery}
                onChange={(e) => setTableSearchQuery(e.target.value)}
                className="bg-white border border-graphite/30 rounded px-2.5 py-1 text-xs w-52 sm:w-64 focus:border-signal focus:outline-none"
              />
            </div>

            {counterTab === "unscanned" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-paper text-graphite/70 font-bold border-b border-graphite/15">
                    <tr>
                      <th className="py-2.5 px-4">الصنف</th>
                      <th className="py-2.5 px-4">الباركود</th>
                      <th className="py-2.5 px-4">الفئة / المورد</th>
                      {!taskSummary?.blindCount && <th className="py-2.5 px-4">الرصيد النظري</th>}
                      <th className="py-2.5 px-4 text-center">إجراء سريع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-graphite/10">
                    {(taskSummary?.unscannedItems || [])
                      .filter((it: any) => {
                        const q = tableSearchQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          (it.name || "").toLowerCase().includes(q) ||
                          (it.barcode || "").toLowerCase().includes(q) ||
                          (it.itemCode || "").toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 200)
                      .map((it: any) => (
                        <tr key={it.id} className="hover:bg-signal/5">
                          <td className="py-2.5 px-4 font-bold text-ink">{it.name}</td>
                          <td className="py-2.5 px-4 font-mono text-graphite/80">{it.barcode}</td>
                          <td className="py-2.5 px-4 text-graphite/65">
                            {[it.category, it.supplier].filter(Boolean).join(" · ") || "—"}
                          </td>
                          {!taskSummary?.blindCount && (
                            <td className="py-2.5 px-4 font-mono tabular-nums">
                              {Number(it.systemQty ?? 0).toLocaleString("en-US")}
                            </td>
                          )}
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setQuery(it.barcode);
                                applySelectedItem(it, it.barcode);
                                setSearchResults([]);
                                focusAndSelectQty();
                              }}
                              className="bg-signal hover:bg-ink text-paper px-3 py-1 rounded-sm text-xs font-semibold cursor-pointer transition-colors"
                            >
                              اختيار للجرد
                            </button>
                          </td>
                        </tr>
                      ))}
                    {(taskSummary?.unscannedItems || []).length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-good font-semibold">
                          تم جرد جميع الأصناف المدرجة في نطاق هذه المهمة.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-paper text-graphite/70 font-bold border-b border-graphite/15">
                    <tr>
                      <th className="py-2.5 px-4">الصنف</th>
                      <th className="py-2.5 px-4">الباركود</th>
                      <th className="py-2.5 px-4">إجمالي المجرود (أساسية)</th>
                      <th className="py-2.5 px-4">توزيع المواقع</th>
                      {!taskSummary?.blindCount && <th className="py-2.5 px-4">النظري / الفرق</th>}
                      <th className="py-2.5 px-4 text-center">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-graphite/10">
                    {(counterTab === "recount" ? taskSummary?.recountItems || [] : taskSummary?.consolidated || [])
                      .filter((c: any) => {
                        const q = tableSearchQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          (c.name || "").toLowerCase().includes(q) ||
                          (c.barcode || "").toLowerCase().includes(q) ||
                          (c.itemCode || "").toLowerCase().includes(q)
                        );
                      })
                      .map((c: any, idx: number) => (
                        <tr key={`${c.itemId || c.barcode}-${idx}`} className={c.flaggedForRecount ? "bg-warn/5" : "hover:bg-signal/5"}>
                          <td className="py-2.5 px-4 font-bold text-ink">
                            <div>{c.name}</div>
                            <div className="text-[11px] font-normal text-graphite/55">{c.scanCount} حركة</div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-graphite/80">{c.barcode}</td>
                          <td className="py-2.5 px-4 font-mono font-bold text-signal tabular-nums">
                            {Number(c.totalQtyInBaseUnits).toLocaleString("en-US")}
                          </td>
                          <td className="py-2.5 px-4 text-graphite/70">
                            {(c.locationsBreakdown || [])
                              .map((lb: any) => `${lb.location}: ${Number(lb.qty).toLocaleString("en-US")}`)
                              .join(" · ")}
                          </td>
                          {!taskSummary?.blindCount && (
                            <td className="py-2.5 px-4 font-mono tabular-nums">
                              <span>{Number(c.systemQty ?? 0).toLocaleString("en-US")}</span>
                              <span className={`mr-1 font-bold ${Number(c.varianceQty) === 0 ? "text-good" : "text-warn"}`}>
                                ({Number(c.varianceQty) > 0 ? `+${c.varianceQty}` : c.varianceQty})
                              </span>
                            </td>
                          )}
                          <td className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setTableSearchQuery(c.barcode);
                                setCounterTab("movements");
                              }}
                              className="border border-graphite/25 hover:border-signal text-ink px-2.5 py-1 rounded-sm text-xs font-semibold cursor-pointer"
                            >
                              عرض حركاته
                            </button>
                          </td>
                        </tr>
                      ))}
                    {(counterTab === "recount" ? taskSummary?.recountItems || [] : taskSummary?.consolidated || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-graphite/50">
                          {counterTab === "recount"
                            ? "لا توجد أصناف تتجاوز حد التفاوت حالياً."
                            : "لا توجد أصناف مجرودة بعد."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Audit Record Items List (All movements with server-side search & pagination) */}
        {counterTab === "movements" && (
        <div className="bg-white border border-graphite/20 rounded-sm shadow-md overflow-hidden">
          <div className="bg-graphite/5 px-4 py-2.5 border-b border-graphite/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-ink text-xs md:text-sm flex items-center gap-2">
                <span>📋 جدول الحركات المنفذة</span>
                <span className="bg-ink text-paper px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums">
                  {scanMeta.totalCount.toLocaleString("en-US")} حركة
                </span>
              </h3>
              <span className="text-[11px] text-graphite/70 bg-paper px-2 py-0.5 rounded border border-graphite/20 font-mono tabular-nums">
                مجموع الكميات: <strong className="text-signal">{scanMeta.totalQtyInUnit.toLocaleString("en-US")}</strong>
                {Math.abs(scanMeta.totalQtyInBaseUnits - scanMeta.totalQtyInUnit) > 0.0001 && (
                  <span className="text-graphite/60 mr-1">
                    ({scanMeta.totalQtyInBaseUnits.toLocaleString("en-US")} أساسية)
                  </span>
                )}
              </span>
              {(debouncedTableSearch.trim() || scanLocationFilter) && (
                <span className="text-[11px] bg-signal/10 text-signal px-2 py-0.5 rounded font-semibold tabular-nums">
                  نتائج التصفية: {scanMeta.filteredCount.toLocaleString("en-US")} حركة
                </span>
              )}
            </div>

            {/* In-table search, location filter & page size selector */}
            <div className="flex flex-wrap items-center gap-2">
              {assignedTaskShelves.length > 1 && (
                <select
                  value={scanLocationFilter}
                  onChange={(e) => {
                    setScanLocationFilter(e.target.value);
                    setScanPage(1);
                  }}
                  className="bg-white border border-graphite/30 rounded px-2 py-1 text-xs font-semibold focus:border-signal cursor-pointer"
                  title="تصفية حسب الرف أو الموقع"
                >
                  <option value="">كل المواقع</option>
                  {assignedTaskShelves.map((loc) => (
                    <option key={loc} value={loc}>
                      📍 {loc}
                    </option>
                  ))}
                </select>
              )}

              <div className="relative">
                <input
                  type="text"
                  placeholder="بحث في كل الحركات (اسم، باركود، رمز، رف)..."
                  value={tableSearchQuery}
                  onChange={(e) => setTableSearchQuery(e.target.value)}
                  className="bg-white border border-graphite/30 rounded px-2.5 py-1 text-xs w-48 md:w-64 focus:border-signal focus:outline-none"
                />
                {tableSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setTableSearchQuery("")}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-graphite/40 hover:text-ink text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              <select
                value={String(scanPageSize)}
                onChange={(e) => {
                  const val = e.target.value === "all" ? "all" : Number(e.target.value);
                  setScanPageSize(val);
                  setScanPage(1);
                }}
                className="bg-white border border-graphite/30 rounded px-2 py-1 text-xs font-semibold focus:border-signal cursor-pointer"
                title="عدد الحركات في الصفحة"
              >
                <option value="25">25 / صفحة</option>
                <option value="50">50 / صفحة</option>
                <option value="100">100 / صفحة</option>
                <option value="all">عرض الكل</option>
              </select>
            </div>
          </div>

          {/* MOBILE RESPONSIVE CARD VIEW (Visible on small screens) */}
          <div className="block md:hidden divide-y divide-graphite/15">
            {loadingScans && recentScans.length === 0 ? (
              <div className="p-8 text-center text-graphite/50 text-xs font-semibold">
                جارٍ تحميل الحركات المنفذة...
              </div>
            ) : (
              recentScans.map((sc, idx) => {
                const rowNum =
                  scanMeta.pageSize === "all"
                    ? idx + 1
                    : (scanMeta.page - 1) * Number(scanMeta.pageSize) + idx + 1;
                return (
              <div key={sc.id} className="p-3 hover:bg-signal/5 transition-colors flex items-center justify-between gap-3">
                {/* FAR RIGHT (أقصى اليمين): Quantity Control with + on top, - on bottom */}
                <div className="flex flex-col items-center justify-center bg-signal/5 p-1.5 rounded border border-signal/20 shrink-0">
                  {/* + Button on Top */}
                  <button
                    type="button"
                    onClick={() => handleAdjustQty(sc, 1)}
                    className="bg-good/15 hover:bg-good hover:text-paper text-good font-black w-11 h-11 rounded-sm flex items-center justify-center text-lg cursor-pointer active:scale-95 transition-transform"
                    title="زيادة الكمية بـ 1"
                  >
                    +
                  </button>

                  {/* Quantity Display in Middle */}
                  <button
                    type="button"
                    onClick={() => openEditModal(sc)}
                    className="my-1 font-mono font-extrabold text-sm text-signal text-center tabular-nums"
                  >
                    <div>{sc.qtyInUnit}</div>
                    <div className="text-[9px] font-sans font-bold text-graphite/70">{sc.unitName || "قطعة"}</div>
                    {sc.qtyInBaseUnits != null && Math.abs(Number(sc.qtyInBaseUnits) - Number(sc.qtyInUnit)) > 0.0001 && (
                      <div className="text-[9px] font-mono text-graphite/60">
                        = {Number(sc.qtyInBaseUnits).toLocaleString("en-US")}
                      </div>
                    )}
                  </button>

                  {/* - Button on Bottom */}
                  <button
                    type="button"
                    onClick={() => handleAdjustQty(sc, -1)}
                    className="bg-warn/15 hover:bg-warn hover:text-paper text-warn font-black w-11 h-11 rounded-sm flex items-center justify-center text-lg cursor-pointer active:scale-95 transition-transform"
                    title="إنقاص الكمية بـ 1"
                  >
                    -
                  </button>
                </div>

                {/* MIDDLE COLUMN (الوسط): Item details across 2-3 neat lines */}
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  {/* Line 1: Index + Item Name */}
                  <div className="font-bold text-ink text-sm leading-tight truncate flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-graphite/50 shrink-0">#{rowNum}</span>
                    <span className="truncate">{sc.item?.name || "صنف قيد المراجعة"}</span>
                  </div>

                  {/* Line 2: Barcode, Supplier, Shelf */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-graphite/70">
                    <span className="font-mono bg-graphite/10 px-1.5 py-0.5 rounded text-graphite/80 font-bold">
                      {sc.barcodeScanned || sc.barcode}
                    </span>
                    <span>📍 {sc.locationLabel || sc.location || assignedTaskShelves[0]}</span>
                  </div>

                  {/* Line 3: Condition, Photo / Notes indicator, Time */}
                  <div className="flex flex-wrap items-center gap-2 text-[10px]">
                    <span
                      className={`px-1.5 py-0.2 rounded font-bold ${
                        sc.condition === "NORMAL"
                          ? "bg-good/15 text-good"
                          : "bg-warn/15 text-warn"
                      }`}
                    >
                      {sc.condition === "NORMAL" ? "سليم ✓" : "تالف ⚠️"}
                    </span>

                    {sc.photoUrl && (
                      <button
                        type="button"
                        onClick={() => openScanPhotoPreview(sc)}
                        className="inline-flex items-center gap-1 text-signal font-bold bg-signal/10 px-1.5 py-0.5 rounded-sm border border-signal/25 cursor-pointer hover:bg-signal hover:text-white transition-colors"
                      >
                        <img src={sc.photoUrl} alt="صورة" className="w-4 h-4 object-cover rounded-xs" />
                        <span>معاينة</span>
                      </button>
                    )}

                    {sc.notes && (
                      <span className="text-graphite/60 truncate max-w-[100px]">📝 {sc.notes}</span>
                    )}

                    <span className="font-mono text-graphite/40 mr-auto">
                      {new Date(sc.createdAt || sc.deviceTimestamp).toLocaleTimeString("ar-SA", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>

                {/* FAR LEFT (أقصى اليسار): Edit & Delete buttons */}
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(sc)}
                    className="bg-signal/10 text-signal hover:bg-signal hover:text-paper p-2 rounded text-xs font-bold cursor-pointer"
                    title="تعديل"
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteScan(sc)}
                    className="text-warn hover:bg-warn/10 p-2 rounded font-bold text-xs cursor-pointer active:scale-95 transition-transform"
                    title="حذف القراءة من الجرد"
                  >
                    🗑️
                  </button>
                </div>
              </div>
                );
              })
            )}

            {!loadingScans && recentScans.length === 0 && (
              <div className="p-8 text-center text-graphite/40 text-xs font-medium">
                {debouncedTableSearch.trim() || scanLocationFilter
                  ? "لا توجد حركات مطابقة لخيارات البحث الحالية."
                  : "لا توجد مدخلات جرد مسجلة بعد."}
              </div>
            )}
          </div>

          {/* DESKTOP TABLE VIEW (Visible on desktop md:screens) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead className="bg-paper text-graphite/70 font-bold border-b border-graphite/15">
                <tr>
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-4">الصنف / المادة</th>
                  <th className="py-3 px-4">الباركود</th>
                  <th className="py-3 px-4 text-center">الكمية المعاينة</th>
                  <th className="py-3 px-4">الرف / الموقع</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4">الصورة / الملاحظات</th>
                  <th className="py-3 px-4">التاريخ والوقت</th>
                  <th className="py-3 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite/10">
                {recentScans.map((sc, idx) => {
                  const rowNum =
                    scanMeta.pageSize === "all"
                      ? idx + 1
                      : (scanMeta.page - 1) * Number(scanMeta.pageSize) + idx + 1;
                  return (
                  <tr key={sc.id} className="hover:bg-signal/5 transition-colors group">
                    <td className="py-3 px-3 text-center font-mono text-[11px] text-graphite/45 tabular-nums">
                      {rowNum}
                    </td>

                    <td onClick={() => openEditModal(sc)} className="py-3 px-4 cursor-pointer">
                      <div className="font-bold text-ink text-sm group-hover:text-signal transition-colors">
                        {sc.item?.name || "صنف قيد المراجعة"}
                      </div>
                      {sc.item?.supplier && (
                        <div className="text-[11px] text-graphite/50">المورد: {sc.item.supplier}</div>
                      )}
                    </td>

                    <td className="py-3 px-4 font-mono font-semibold text-graphite/80">
                      {sc.barcodeScanned || sc.barcode}
                    </td>

                    {/* Quick +/- Quantity Control */}
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAdjustQty(sc, -1)}
                          className="bg-graphite/10 hover:bg-warn hover:text-paper text-ink font-bold w-7 h-7 rounded flex items-center justify-center text-sm transition-colors cursor-pointer select-none"
                          title="إنقاص الكمية بـ 1"
                        >
                          -
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(sc)}
                          className="font-mono font-extrabold text-base text-signal px-3 py-1 bg-signal/10 rounded border border-signal/20 hover:bg-signal/20 transition-colors cursor-pointer text-center"
                        >
                          <div>{sc.qtyInUnit} {sc.unitName || "قطعة"}</div>
                          {sc.qtyInBaseUnits != null && Math.abs(Number(sc.qtyInBaseUnits) - Number(sc.qtyInUnit)) > 0.0001 && (
                            <div className="text-[10px] font-mono font-semibold text-graphite/70">
                              = {Number(sc.qtyInBaseUnits).toLocaleString("en-US")} أساسية
                            </div>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAdjustQty(sc, 1)}
                          className="bg-graphite/10 hover:bg-good hover:text-paper text-ink font-bold w-7 h-7 rounded flex items-center justify-center text-sm transition-colors cursor-pointer select-none"
                          title="زيادة الكمية بـ 1"
                        >
                          +
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-medium text-graphite/80">
                      <span className="bg-graphite/10 px-2 py-1 rounded text-[11px] font-semibold">
                        📍 {sc.locationLabel || sc.location || assignedTaskShelves[0] || "رف 1"}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded text-[10px] font-bold ${
                          sc.condition === "NORMAL"
                            ? "bg-good/15 text-good"
                            : "bg-warn/15 text-warn"
                        }`}
                      >
                        {sc.condition === "NORMAL" ? "سليم ✓" : "تالف ⚠️"}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-[11px] text-graphite/70">
                      <div className="flex items-center gap-2">
                        {sc.photoUrl && (
                          <button
                            type="button"
                            onClick={() => openScanPhotoPreview(sc)}
                            className="group/thumb relative w-12 h-12 rounded-sm border border-graphite/25 overflow-hidden shrink-0 cursor-pointer hover:border-signal transition-colors"
                            title="انقر لمعاينة الصورة بالحجم الكامل"
                          >
                            <img src={sc.photoUrl} alt="صورة الصنف" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            <span className="absolute inset-0 bg-ink/45 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <ZoomIn className="w-4 h-4" />
                            </span>
                          </button>
                        )}
                        {sc.notes ? (
                          <span className="truncate max-w-[120px]" title={sc.notes}>📝 {sc.notes}</span>
                        ) : (
                          !sc.photoUrl && <span className="text-graphite/40">-</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono text-[10px] text-graphite/50">
                      {new Date(sc.createdAt || sc.deviceTimestamp).toLocaleTimeString("ar-SA", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>

                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(sc)}
                          className="bg-signal/10 text-signal hover:bg-signal hover:text-paper px-3 py-1 rounded text-xs font-bold transition-colors cursor-pointer"
                        >
                          ✏️ تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteScan(sc)}
                          className="bg-warn/10 text-warn hover:bg-warn hover:text-paper px-3 py-1 rounded font-bold text-xs cursor-pointer transition-colors"
                          title="حذف القراءة من الجرد"
                        >
                          🗑️ حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}

                {!loadingScans && recentScans.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-graphite/40 font-medium">
                      {debouncedTableSearch.trim() || scanLocationFilter
                        ? "لا توجد حركات مطابقة لخيارات البحث الحالية."
                        : "لا توجد مدخلات جرد مسجلة في هذه المهمة حتى الآن."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer Bar */}
          {scanMeta.filteredCount > 0 && (
            <div className="bg-paper/60 px-4 py-2.5 border-t border-graphite/15 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-graphite/70 font-mono tabular-nums">
                {scanMeta.pageSize === "all" ? (
                  <span>عرض جميع الحركات ({scanMeta.filteredCount.toLocaleString("en-US")})</span>
                ) : (
                  <span>
                    عرض{" "}
                    <strong className="text-ink">
                      {((scanMeta.page - 1) * Number(scanMeta.pageSize) + 1).toLocaleString("en-US")}
                    </strong>
                    {" – "}
                    <strong className="text-ink">
                      {Math.min(scanMeta.page * Number(scanMeta.pageSize), scanMeta.filteredCount).toLocaleString("en-US")}
                    </strong>
                    {" من أصل "}
                    <strong className="text-signal">{scanMeta.filteredCount.toLocaleString("en-US")}</strong> حركة
                  </span>
                )}
                {loadingScans && <span className="mr-2 text-signal font-sans">· جارٍ التحديث...</span>}
              </div>

              {scanMeta.totalPages > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={scanMeta.page <= 1 || loadingScans}
                    onClick={() => setScanPage(1)}
                    className="px-2 py-1 rounded border border-graphite/25 bg-white hover:border-signal disabled:opacity-40 cursor-pointer text-[11px] font-semibold"
                  >
                    الأولى
                  </button>
                  <button
                    type="button"
                    disabled={scanMeta.page <= 1 || loadingScans}
                    onClick={() => setScanPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-graphite/25 bg-white hover:border-signal disabled:opacity-40 cursor-pointer text-[11px] font-semibold"
                  >
                    السابق
                  </button>

                  {(() => {
                    const pages: Array<number | "dots"> = [];
                    const total = scanMeta.totalPages;
                    const curr = scanMeta.page;
                    const start = Math.max(1, curr - 2);
                    const end = Math.min(total, curr + 2);
                    if (start > 1) {
                      pages.push(1);
                      if (start > 2) pages.push("dots");
                    }
                    for (let p = start; p <= end; p++) pages.push(p);
                    if (end < total) {
                      if (end < total - 1) pages.push("dots");
                      pages.push(total);
                    }
                    return pages.map((p, i) =>
                      p === "dots" ? (
                        <span key={`dots-${i}`} className="px-1.5 text-graphite/45">
                          …
                        </span>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          disabled={loadingScans}
                          onClick={() => setScanPage(p)}
                          className={`min-w-[28px] px-2 py-1 rounded border font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                            p === curr
                              ? "bg-signal text-paper border-signal"
                              : "bg-white text-ink border-graphite/25 hover:border-signal"
                          }`}
                        >
                          {p}
                        </button>
                      )
                    );
                  })()}

                  <button
                    type="button"
                    disabled={scanMeta.page >= scanMeta.totalPages || loadingScans}
                    onClick={() => setScanPage((p) => Math.min(scanMeta.totalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-graphite/25 bg-white hover:border-signal disabled:opacity-40 cursor-pointer text-[11px] font-semibold"
                  >
                    التالي
                  </button>
                  <button
                    type="button"
                    disabled={scanMeta.page >= scanMeta.totalPages || loadingScans}
                    onClick={() => setScanPage(scanMeta.totalPages)}
                    className="px-2 py-1 rounded border border-graphite/25 bg-white hover:border-signal disabled:opacity-40 cursor-pointer text-[11px] font-semibold"
                  >
                    الأخيرة
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Bottom Actions Bar: Finish Audit (Temporary or Final) */}
      <div className="bg-ink text-paper px-4 sm:px-6 py-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="text-xs text-white/75 font-medium flex items-center gap-2">
          <span>إجمالي الحركات المجرودة:</span>
          <span className="bg-white/15 text-white font-mono font-bold px-2.5 py-0.5 rounded-sm text-sm tabular-nums">
            {scanMeta.totalCount.toLocaleString("en-US")} حركة
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Button 1: Finish Temporarily (Resume Later) */}
          <button
            type="button"
            disabled={submittingTask}
            onClick={handleFinishTemporarily}
            className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-5 py-2 rounded-sm text-xs md:text-sm font-bold transition-colors cursor-pointer flex items-center gap-2"
          >
            <span>⏸️</span>
            <span>إنهاء مؤقت (حفظ واستكمال لاحقاً)</span>
          </button>

          {/* Button 2: Final Submission to Management */}
          <button
            type="button"
            disabled={submittingTask}
            onClick={() => setShowFinalSubmitConfirmModal(true)}
            className="bg-signal hover:bg-good text-paper px-6 py-2 rounded-sm text-xs md:text-sm font-bold transition-colors cursor-pointer shadow-md flex items-center gap-2"
          >
            <span>🚀</span>
            <span>{submittingTask ? "جارٍ الرفع..." : "إنهاء الجرد ورفعه للإدارة (تسليم نهائي)"}</span>
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Final Audit Submission */}
      {showFinalSubmitConfirmModal && (
        <div className="fixed inset-0 bg-ink/80 backdrop-blur-xs z-[80] flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-graphite/20 shadow-2xl max-w-md w-full p-5 space-y-4 animate-fade-in text-right" dir="rtl">
            <div className="flex items-center justify-between border-b border-graphite/15 pb-2">
              <h3 className="font-bold text-sm md:text-base text-ink flex items-center gap-2">
                <span>🚀 تأكيد رفع وتسليم الجرد الفعلي للإدارة</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowFinalSubmitConfirmModal(false)}
                className="text-graphite/50 hover:text-ink font-bold text-base cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-paper p-3 rounded-sm border border-graphite/15 text-xs text-graphite/80 space-y-2">
              <div className="flex justify-between border-b border-graphite/10 pb-1">
                <span className="font-bold text-graphite/60">رقم المهمة:</span>
                <span className="font-mono font-bold text-ink">{task.taskNumber}</span>
              </div>
              <div className="flex justify-between border-b border-graphite/10 pb-1">
                <span className="font-bold text-graphite/60">المستودع:</span>
                <span className="font-bold text-ink">{assignedWarehouseName}</span>
              </div>
              <div className="flex justify-between border-b border-graphite/10 pb-1">
                <span className="font-bold text-graphite/60">عدد الحركات المجرودة:</span>
                <span className="font-bold text-signal">{scanMeta.totalCount.toLocaleString("en-US")} حركة</span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold text-graphite/60">إجمالي الكميات (أساسية):</span>
                <span className="font-bold text-good">
                  {scanMeta.totalQtyInBaseUnits.toLocaleString("en-US")} قطعة
                </span>
              </div>
            </div>

            {taskSummary && taskSummary.unscannedCount > 0 && (
              <div className="bg-warn/10 border border-warn/25 rounded-sm p-2.5 text-xs text-warn font-semibold">
                تنبيه: لا يزال هناك {taskSummary.unscannedCount.toLocaleString("en-US")} صنف في نطاق المهمة لم يُجرد بعد ({taskSummary.progressPct}% مكتمل).
              </div>
            )}

            <p className="text-xs text-graphite/70 leading-relaxed font-medium">
              عند التأكيد، ستتحول حالة المهمة إلى <span className="font-bold text-warn">[قيد المراجعة]</span> وسيتم إرسال كافة القراءات المخزنة مباشرة لمسؤول النظام للمطابقة والاعتماد النهائي.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowFinalSubmitConfirmModal(false)}
                className="px-4 py-2 text-xs font-bold border border-graphite/30 rounded hover:bg-graphite/10 cursor-pointer"
              >
                إلغاء ✕
              </button>
              <button
                type="button"
                disabled={submittingTask}
                onClick={handleConfirmSubmitFinalAudit}
                className="bg-signal text-paper px-6 py-2 rounded text-xs font-bold hover:bg-good transition-colors cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <span>🚀</span>
                <span>{submittingTask ? "جارٍ التسليم..." : "تأكيد الرفع والتسليم النهائي"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Modal */}
      {editingScan && (
        <div className="fixed inset-0 bg-ink/70 backdrop-blur-xs z-50 flex items-center justify-center p-3">
          <div className="bg-white rounded-sm border border-graphite/20 shadow-2xl max-w-md w-full p-4 space-y-3 max-h-[90vh] overflow-y-auto animate-fade-in" dir="rtl">
            <div className="flex items-center justify-between border-b border-graphite/15 pb-2">
              <h3 className="font-bold text-xs md:text-sm text-ink flex items-center gap-1.5">
                <span>✏️ تعديل بيانات قراءة الجرد</span>
              </h3>
              <button onClick={() => setEditingScan(null)} className="text-graphite/50 hover:text-ink font-bold text-base cursor-pointer">✕</button>
            </div>

            <div className="bg-paper p-2.5 rounded-sm border border-graphite/15 text-xs text-graphite/70">
              <span className="font-bold text-ink text-xs md:text-sm block">{editingScan.item?.name || "صنف مفحوص"}</span>
              <span className="font-mono text-graphite/60 text-[11px] mt-0.5 block">الباركود: {editingScan.barcodeScanned || editingScan.barcode}</span>
            </div>

            <form onSubmit={handleSaveFullEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {/* Locked Assigned Warehouse */}
                <div>
                  <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">المستودع (المسند)</label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    className="w-full border border-graphite/20 rounded-sm px-2 py-1 text-xs font-bold bg-graphite/10 text-graphite/70 cursor-not-allowed truncate"
                    value={assignedWarehouseName}
                  />
                </div>

                {/* Shelf / Location Constrained to Assigned Shelves */}
                <div>
                  <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">الرف / الموقع المسند</label>
                  <select
                    className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs font-bold bg-white focus:border-signal cursor-pointer"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                  >
                    {assignedTaskShelves.map((loc) => (
                      <option key={loc} value={loc}>📍 {loc}</option>
                    ))}
                  </select>
                </div>

                {/* Quantity (accepts math expressions like 6*24) */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <label className="block text-[10px] font-bold text-graphite/70">الكمية (أو معادلة)</label>
                    {hasEditEquation && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1 rounded-xs ${
                          parsedEditQty !== null && parsedEditQty > 0
                            ? "bg-good/15 text-good"
                            : "bg-warn/15 text-warn"
                        }`}
                      >
                        {parsedEditQty !== null && parsedEditQty > 0 ? `= ${parsedEditQty}` : "…"}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="text"
                    dir="ltr"
                    placeholder="1 أو 6*24"
                    required
                    className={`w-full border-2 rounded-sm px-2 py-1 text-sm font-mono font-bold text-signal text-center focus:outline-none bg-white ${
                      parsedEditQty === null || parsedEditQty <= 0 ? "border-warn" : "border-signal"
                    }`}
                    value={editQtyText}
                    onChange={(e) => setEditQtyText(normalizeNumericExpressionInput(e.target.value))}
                  />
                </div>

                {/* Unit Selector */}
                <div>
                  <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">الوحدة</label>
                  <select
                    className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs font-bold bg-white focus:border-signal"
                    value={editUnitName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setEditUnitName(nextName);
                      const matched = editingScan.item?.units?.find((u: any) => u.unitName === nextName);
                      if (matched) setEditQtyPerUnit(Number(matched.qtyPerUnit) || 1);
                    }}
                  >
                    {Array.isArray(editingScan.item?.units) && editingScan.item.units.length > 0 ? (
                      <>
                        {!editingScan.item.units.some((u: any) => u.unitName === editUnitName) && (
                          <option value={editUnitName}>
                            {editUnitName} ({editQtyPerUnit})
                          </option>
                        )}
                        {editingScan.item.units.map((u: any) => (
                          <option key={u.id || u.unitName} value={u.unitName}>
                            {u.unitName} ({u.qtyPerUnit})
                          </option>
                        ))}
                      </>
                    ) : (
                      <option value={editUnitName}>
                        {editUnitName} ({editQtyPerUnit})
                      </option>
                    )}
                  </select>
                  {editQtyPerUnit > 1 && parsedEditQty !== null && parsedEditQty > 0 && (
                    <div className="text-[10px] text-graphite/65 font-mono mt-0.5">
                      = {(parsedEditQty * editQtyPerUnit).toLocaleString("en-US")} بالوحدة الأساسية
                    </div>
                  )}
                </div>

                {/* Condition */}
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">حالة الصنف</label>
                  <select
                    className="w-full border border-graphite/30 rounded-sm px-2 py-1 text-xs font-bold bg-white focus:border-signal"
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as any)}
                  >
                    <option value="NORMAL">سليم ✓</option>
                    <option value="DAMAGED">تالف ⚠️</option>
                  </select>
                </div>
              </div>

              {/* Photo Attachment */}
              <div>
                <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">صورة الصنف / التلف</label>
                <div className="flex items-center gap-2">
                  <label className="bg-graphite/10 hover:bg-graphite/20 text-ink px-3 py-1 rounded cursor-pointer text-[11px] font-bold flex items-center gap-1 border border-graphite/20">
                    📷 <span>{editPhotoUrl ? "تغيير الصورة ↻" : "إرفاق صورة"}</span>
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleEditPhotoUpload} />
                  </label>
                  {editPhotoUrl && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoPreview({
                            items: [
                              {
                                url: editPhotoUrl,
                                title: editingScan.item?.name || "صورة الصنف",
                                barcode: editingScan.barcodeScanned || editingScan.barcode,
                              },
                            ],
                            initialIndex: 0,
                          })
                        }
                        className="group relative w-12 h-12 rounded-sm border border-graphite/30 overflow-hidden cursor-pointer hover:border-signal"
                        title="تكبير الصورة"
                      >
                        <img src={editPhotoUrl} alt="تعديل الصورة" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        <span className="absolute inset-0 bg-ink/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <ZoomIn className="w-4 h-4" />
                        </span>
                      </button>
                      <button type="button" onClick={() => setEditPhotoUrl("")} className="text-warn text-xs font-bold cursor-pointer">إزالة</button>
                    </div>
                  )}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-[10px] font-bold text-graphite/70 mb-0.5">ملاحظة على الصنف</label>
                <textarea
                  rows={2}
                  placeholder="ملاحظات على حالة الغلاف، التلف..."
                  className="w-full border border-graphite/30 rounded-sm p-1.5 text-xs focus:border-signal bg-white"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-graphite/15">
                <button
                  type="button"
                  onClick={() => requestDeleteScan(editingScan)}
                  className="text-warn hover:bg-warn/10 px-2.5 py-1 text-xs font-bold border border-warn/30 rounded cursor-pointer transition-colors flex items-center gap-1"
                >
                  <span>🗑️ حذف القراءة</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingScan(null)}
                    className="px-3 py-1 text-xs font-bold border border-graphite/30 rounded hover:bg-graphite/10 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="bg-signal text-paper px-4 py-1.5 rounded text-xs font-bold hover:bg-ink transition-colors cursor-pointer shadow-xs"
                  >
                    {savingEdit ? "جارٍ الحفظ..." : "حفظ التعديلات (Enter ↵)"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal (Iframe safe, no window.confirm) */}
      {recordToDelete && (
        <div className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-[999] flex items-center justify-center p-3 animate-fade-in" dir="rtl">
          <div className="bg-white rounded-lg border border-warn/30 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3 text-warn">
              <div className="w-10 h-10 rounded-full bg-warn/15 flex items-center justify-center text-xl shrink-0">
                🗑️
              </div>
              <div>
                <h3 className="font-bold text-sm text-ink">تأكيد حذف قراءة الجرد</h3>
                <p className="text-[11px] text-graphite/60">هذا الإجراء سيحذف القراءة المسجلة من جدول الجرد</p>
              </div>
            </div>

            <div className="bg-paper p-3 rounded border border-graphite/15 text-xs space-y-1.5">
              <div className="font-bold text-ink text-sm truncate">
                {recordToDelete.item?.name || "صنف مسجل"}
              </div>
              <div className="flex items-center justify-between text-graphite/70 text-[11px] font-mono">
                <span>الباركود: {recordToDelete.barcodeScanned || recordToDelete.barcode}</span>
                <span className="font-bold text-signal">{recordToDelete.qtyInUnit} {recordToDelete.unitName || "قطعة"}</span>
              </div>
              <div className="text-[11px] text-graphite/60">
                الموقع: 📍 {recordToDelete.locationLabel || recordToDelete.location || "الموقع المسند"}
              </div>
            </div>

            <p className="text-xs text-graphite/80 font-medium">
              هل أنت متأكد من رغبتك في إزالة هذا السجل نهائياً من جرد هذه المهمة؟
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/15">
              <button
                type="button"
                onClick={() => setRecordToDelete(null)}
                disabled={deletingRecord}
                className="px-4 py-2 text-xs font-bold border border-graphite/30 rounded hover:bg-graphite/10 cursor-pointer transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmDeleteScan}
                disabled={deletingRecord}
                className="bg-warn hover:bg-ink text-paper px-4 py-2 rounded text-xs font-bold transition-colors cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <span>{deletingRecord ? "جارٍ الحذف..." : "نعم، حذف القراءة"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
