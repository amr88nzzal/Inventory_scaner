import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  PackageX,
  Printer,
  RefreshCw,
  Scale,
  Search,
  X,
  ZoomIn,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { StatusBadge } from "./DashboardHome";
import PhotoPreviewModal, { PhotoPreviewItem } from "../components/PhotoPreviewModal";

type PhaseFilter = "ALL" | "IN_PROGRESS" | "COMPLETED";
type PreviewTab = "summary" | "records" | "unscanned" | "photos";
type SummaryFilter = "ALL" | "FLAGGED" | "MATCHED" | "DAMAGED";

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ar-EG", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatNumber(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export default function Reports() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>("ALL");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("");
  const [taskSearch, setTaskSearch] = useState("");

  const [reports, setReports] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [previewTab, setPreviewTab] = useState<PreviewTab>("summary");
  const [summarySearch, setSummarySearch] = useState("");
  const [summaryFilter, setSummaryFilter] = useState<SummaryFilter>("ALL");
  const [recordSearch, setRecordSearch] = useState("");
  const [unscannedSearch, setUnscannedSearch] = useState("");

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [approvingTask, setApprovingTask] = useState(false);
  const [showRecountModal, setShowRecountModal] = useState(false);
  const [recountNote, setRecountNote] = useState("");
  const [requestingRecount, setRequestingRecount] = useState(false);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [zeroUnscannedOnSettle, setZeroUnscannedOnSettle] = useState(false);
  const [settlingTask, setSettlingTask] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ items: PhotoPreviewItem[]; initialIndex: number } | null>(null);

  async function loadReports(keepSelection = true) {
    setLoadingList(true);
    setListError(null);
    try {
      const [reportRows, warehouseRows] = await Promise.all([
        api.listAuditReports(),
        api.listWarehouses().catch(() => []),
      ]);
      const safeReports = Array.isArray(reportRows) ? reportRows : [];
      setReports(safeReports);
      setWarehouses(Array.isArray(warehouseRows) ? warehouseRows : []);

      if (safeReports.length === 0) {
        setSelectedTaskId(null);
        setDetail(null);
      } else if (!keepSelection || !selectedTaskId || !safeReports.some((r) => r.id === selectedTaskId)) {
        setSelectedTaskId(safeReports[0].id);
      }
    } catch (err: any) {
      setListError(err?.message || "تعذر تحميل قائمة تقارير الجرد.");
      setReports([]);
    } finally {
      setLoadingList(false);
    }
  }

  async function loadDetail(taskId: string) {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const data = await api.getAuditReport(taskId);
      setDetail(data);
    } catch (err: any) {
      setDetailError(err?.message || "تعذر تحميل تفاصيل التقرير.");
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    loadReports(false);
  }, []);

  useEffect(() => {
    if (selectedTaskId) {
      loadDetail(selectedTaskId);
    } else {
      setDetail(null);
    }
  }, [selectedTaskId]);

  const phaseCounts = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    for (const r of reports) {
      if (r.phase === "IN_PROGRESS") inProgress += 1;
      else completed += 1;
    }
    return { all: reports.length, inProgress, completed };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return reports.filter((r) => {
      if (phaseFilter !== "ALL" && r.phase !== phaseFilter) return false;
      if (warehouseFilter && r.warehouse?.id !== warehouseFilter) return false;
      if (!q) return true;
      const hay = [
        r.taskNumber,
        r.warehouse?.name,
        ...(Array.isArray(r.assignees) ? r.assignees.map((a: any) => a?.name) : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [reports, phaseFilter, warehouseFilter, taskSearch]);

  useEffect(() => {
    if (filteredReports.length > 0 && !filteredReports.some((r) => r.id === selectedTaskId)) {
      setSelectedTaskId(filteredReports[0].id);
    }
  }, [filteredReports, selectedTaskId]);

  const filteredSummary = useMemo(() => {
    const rows: any[] = Array.isArray(detail?.summary) ? detail.summary : [];
    const q = summarySearch.trim().toLowerCase();
    return rows.filter((s) => {
      if (summaryFilter === "FLAGGED" && !s.flaggedForRecount) return false;
      if (summaryFilter === "MATCHED" && s.flaggedForRecount) return false;
      if (summaryFilter === "DAMAGED" && !(Number(s.damagedQty) > 0)) return false;
      if (!q) return true;
      const hay = [s.itemCode, s.barcode, s.name, s.supplier, s.category, ...(s.locations || [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [detail, summarySearch, summaryFilter]);

  const filteredRecords = useMemo(() => {
    const rows: any[] = Array.isArray(detail?.records) ? detail.records : [];
    const q = recordSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const hay = [r.barcodeScanned, r.itemCode, r.itemName, r.employeeName, r.locationLabel, r.unitName, r.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [detail, recordSearch]);

  const filteredUnscanned = useMemo(() => {
    const rows: any[] = Array.isArray(detail?.unscannedItems) ? detail.unscannedItems : [];
    const q = unscannedSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((u) => {
      const hay = [u.itemCode, u.barcode, u.name, u.supplier, u.category, u.warehouseName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [detail, unscannedSearch]);

  const photoRecords = useMemo(() => {
    const rows: any[] = Array.isArray(detail?.records) ? detail.records : [];
    return rows.filter((r) => Boolean(r?.photoUrl));
  }, [detail]);

  const filteredPhotoRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    if (!q) return photoRecords;
    return photoRecords.filter((r) => {
      const hay = [r.barcodeScanned, r.itemCode, r.itemName, r.employeeName, r.locationLabel]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [photoRecords, recordSearch]);

  function openPhotoGallery(recordId?: string) {
    if (photoRecords.length === 0) return;
    const galleryItems: PhotoPreviewItem[] = photoRecords.map((r) => ({
      url: r.photoUrl,
      title: r.itemName || "صنف مجرود",
      barcode: r.barcodeScanned,
      subtitle: `الموظف: ${r.employeeName || "—"} • الموقع: ${r.locationLabel || "—"} • الكمية: ${formatNumber(r.qtyInUnit)} ${r.unitName || ""} • ${formatDateTime(r.deviceTimestamp)}`,
      badge: {
        label: r.condition === "DAMAGED" ? "تالف" : "سليم",
        tone: r.condition === "DAMAGED" ? "warn" : "good",
      },
    }));
    const foundIdx = recordId ? photoRecords.findIndex((r) => r.id === recordId) : 0;
    setPhotoPreview({
      items: galleryItems,
      initialIndex: foundIdx >= 0 ? foundIdx : 0,
    });
  }

  async function handleDownload(
    taskId: string,
    format: "xlsx" | "csv",
    mode: "summary" | "detailed" | "unscanned" = "summary",
    taskNumber?: string
  ) {
    const key = `${taskId}-${format}-${mode}`;
    setDownloadingKey(key);
    setListError(null);
    try {
      await api.downloadAuditReport(taskId, format, mode, taskNumber);
    } catch (err: any) {
      setListError(err?.message || "تعذر تصدير ملف التقرير.");
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleApproveTask(taskId: string) {
    setApprovingTask(true);
    setDetailError(null);
    setActionSuccess(null);
    try {
      await api.updateTaskStatus(taskId, "APPROVED");
      setActionSuccess("تم اعتماد تقرير الجرد بنجاح. يمكنك الآن تسوية الأرصدة في النظام.");
      await Promise.all([loadReports(true), loadDetail(taskId)]);
    } catch (err: any) {
      setDetailError(err?.message || "تعذر اعتماد مهمة الجرد.");
    } finally {
      setApprovingTask(false);
    }
  }

  async function handleConfirmSettle() {
    if (!selectedTask) return;
    setSettlingTask(true);
    setDetailError(null);
    setActionSuccess(null);
    try {
      const res = await api.settleAuditReport(selectedTask.id, zeroUnscannedOnSettle);
      setShowSettleModal(false);
      setZeroUnscannedOnSettle(false);
      setActionSuccess(
        `تمت تسوية أرصدة ${formatNumber(res.updatedCount)} صنف بنجاح${
          res.zeroedCount > 0 ? ` وتصفير ${formatNumber(res.zeroedCount)} صنف غير مجرود` : ""
        }.`
      );
      await Promise.all([loadReports(true), loadDetail(selectedTask.id)]);
    } catch (err: any) {
      setDetailError(err?.message || "تعذر تنفيذ تسوية الأرصدة.");
    } finally {
      setSettlingTask(false);
    }
  }

  async function handleConfirmRequestRecount(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask) return;
    setRequestingRecount(true);
    setDetailError(null);
    setActionSuccess(null);
    try {
      const res = await api.requestTaskRecount(selectedTask.id, recountNote);
      setShowRecountModal(false);
      setRecountNote("");
      setActionSuccess(
        `تم إرسال طلب إعادة العد للموظفين المعينين (${formatNumber(res.flaggedCount)} صنف يتجاوز الحد المسموح).`
      );
      await Promise.all([loadReports(true), loadDetail(selectedTask.id)]);
    } catch (err: any) {
      setDetailError(err?.message || "تعذر إرسال طلب إعادة العد.");
    } finally {
      setRequestingRecount(false);
    }
  }

  const selectedTask = detail?.task;
  const totals = detail?.totals;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">تقارير الجرد</h1>
          <p className="text-xs text-graphite/65 mt-1">
            عرض ومراجعة وتصدير تقارير الجرد المنفذ والجرد قيد التنفيذ بصيغة Excel و CSV أو الطباعة المباشرة.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadReports(true);
            if (selectedTaskId) loadDetail(selectedTaskId);
          }}
          disabled={loadingList}
          className="border border-graphite/20 bg-white text-ink px-3.5 py-2 rounded-sm text-xs font-semibold hover:border-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer w-fit disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin" : ""}`} />
          <span>تحديث التقارير</span>
        </button>
      </div>

      {listError && (
        <div className="text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm px-3 py-2.5 font-medium flex items-center justify-between no-print">
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => setListError(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Phase Segmented Control + Filters */}
      <div className="border border-graphite/15 rounded-sm bg-white p-4 space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap border border-graphite/15 rounded-sm bg-canvas p-1 gap-1 w-fit">
            {(
              [
                { id: "ALL", label: "كل المهام", count: phaseCounts.all },
                { id: "IN_PROGRESS", label: "الجرد قيد التنفيذ", count: phaseCounts.inProgress },
                { id: "COMPLETED", label: "الجرد المنفذ", count: phaseCounts.completed },
              ] as const
            ).map((tab) => {
              const active = phaseFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPhaseFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2 ${
                    active
                      ? "bg-ink text-paper"
                      : "text-graphite hover:text-ink hover:bg-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-sm ${
                      active ? "bg-white/15 text-paper" : "bg-graphite/10 text-graphite"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-graphite/45 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="بحث برقم المهمة، المستودع، أو الموظف..."
                className="w-full border border-graphite/20 rounded-sm pr-9 pl-3 py-2 text-xs bg-white focus:border-signal focus:outline-none"
              />
            </div>

            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="border border-graphite/20 rounded-sm px-3 py-2 text-xs bg-white focus:border-signal focus:outline-none min-w-[170px]"
            >
              <option value="">كل المستودعات</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tasks Table */}
        <div className="border border-graphite/15 rounded-sm overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
              <tr>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">رقم المهمة</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">المستودع</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">المرحلة</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">الحالة</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">الأصناف / القراءات</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">الفعلي / النظري</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">فروقات / لم تُجرد</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">آخر قراءة</th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap text-left">تحميل ومعاينة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite/10">
              {loadingList &&
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-3 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-28 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-5 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-16 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-20 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-12 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-4 w-28 bg-graphite/10 rounded-sm" /></td>
                    <td className="px-3 py-3"><div className="h-7 w-36 bg-graphite/10 rounded-sm mr-auto" /></td>
                  </tr>
                ))}

              {!loadingList &&
                filteredReports.map((r) => {
                  const isSelected = r.id === selectedTaskId;
                  const isInProgress = r.phase === "IN_PROGRESS";
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedTaskId(r.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-signal/6" : "hover:bg-graphite/5"
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink whitespace-nowrap">
                        <div>{r.taskNumber}</div>
                        {r.settledAt && (
                          <span className="text-[10px] font-sans text-good font-semibold">✓ تمت التسوية</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-ink">{r.warehouse?.name || "—"}</div>
                        <div className="text-[11px] text-graphite/55 truncate max-w-[160px]">
                          {r.assignees?.map((a: any) => a.name).join("، ") || "غير معين"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            isInProgress ? "text-signal" : "text-good"
                          }`}
                        >
                          {isInProgress ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isInProgress ? "قيد التنفيذ" : "منفذ"}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap text-graphite">
                        {formatNumber(r.totalItems)} صنف ({formatNumber(r.totalRecords)})
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-ink">{formatNumber(r.totalCountedQty)}</span>
                        <span className="text-graphite/45"> / {formatNumber(r.totalSystemQty)}</span>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          {r.flaggedCount > 0 ? (
                            <span className="text-warn font-semibold">{formatNumber(r.flaggedCount)} فروقات</span>
                          ) : (
                            <span className="text-good font-medium">مطابق</span>
                          )}
                          {Number(r.unscannedCount) > 0 && (
                            <span className="text-[11px] text-graphite/65">
                              لم يُجرد: {formatNumber(r.unscannedCount)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-graphite/70 whitespace-nowrap">
                        {formatDateTime(r.lastScanAt)}
                      </td>
                      <td
                        className="px-3 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedTaskId(r.id)}
                            className={`px-2.5 py-1 rounded-sm text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                              isSelected
                                ? "bg-ink text-paper border-ink"
                                : "bg-white text-ink border-graphite/20 hover:border-ink"
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownload(r.id, "xlsx", "summary", r.taskNumber)}
                            disabled={downloadingKey === `${r.id}-xlsx-summary`}
                            className="px-2.5 py-1 rounded-sm text-xs font-semibold bg-good/10 text-good border border-good/25 hover:bg-good hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            title="تحميل ملف Excel كامل"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Excel</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownload(r.id, "csv", "summary", r.taskNumber)}
                            disabled={downloadingKey === `${r.id}-csv-summary`}
                            className="px-2.5 py-1 rounded-sm text-xs font-semibold bg-graphite/5 text-ink border border-graphite/20 hover:bg-ink hover:text-paper transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            title="تحميل CSV ملخص"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>CSV</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

              {!loadingList && filteredReports.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-graphite/60">
                    لا توجد مهام جرد مطابقة لمعايير التصفية الحالية.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Report Preview */}
      {selectedTaskId && (
        <div className="border border-graphite/15 rounded-sm bg-white p-5 space-y-5 animate-fade-in">
          {loadingDetail && (
            <div className="space-y-4 animate-pulse">
              <div className="h-6 w-64 bg-graphite/10 rounded-sm" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-20 bg-graphite/8 rounded-sm" />
                ))}
              </div>
              <div className="h-48 bg-graphite/8 rounded-sm" />
            </div>
          )}

          {!loadingDetail && detailError && (
            <div className="text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm px-3 py-3 font-medium">
              {detailError}
            </div>
          )}

          {!loadingDetail && actionSuccess && (
            <div className="text-xs text-good bg-good/10 border border-good/25 rounded-sm px-3 py-2.5 font-medium flex items-center justify-between no-print">
              <span>{actionSuccess}</span>
              <button type="button" onClick={() => setActionSuccess(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {!loadingDetail && selectedTask && totals && (
            <>
              {/* Report Banner & Export Controls */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-graphite/10">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-lg font-bold text-ink">
                      تقرير الجرد للمهمة{" "}
                      <span className="font-mono text-signal">{selectedTask.taskNumber}</span>
                    </h2>
                    <StatusBadge status={selectedTask.status} />
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-sm border ${
                        selectedTask.phase === "IN_PROGRESS"
                          ? "bg-signal/10 text-signal border-signal/25"
                          : "bg-good/10 text-good border-good/25"
                      }`}
                    >
                      {selectedTask.phase === "IN_PROGRESS" ? "جرد قيد التنفيذ (مباشر)" : "جرد منفذ"}
                    </span>
                    {selectedTask.settledAt && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-sm border bg-good/10 text-good border-good/25 inline-flex items-center gap-1">
                        <Scale className="w-3.5 h-3.5" />
                        <span>تمت التسوية: {formatDateTime(selectedTask.settledAt)}</span>
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-graphite/70 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      المستودع: <strong className="text-ink">{selectedTask.warehouse?.name || "—"}</strong>
                    </span>
                    <span>
                      الموظفون:{" "}
                      <strong className="text-ink">
                        {selectedTask.assignees?.map((a: any) => a.name).join("، ") || "—"}
                      </strong>
                    </span>
                    <span>
                      بدء المهمة:{" "}
                      <strong className="text-ink">{formatDateTime(selectedTask.startTime)}</strong>
                    </span>
                    {selectedTask.generalRecountTolerancePct !== null && (
                      <span>
                        نسبة السماح:{" "}
                        <strong className="font-mono text-ink">
                          {selectedTask.generalRecountTolerancePct}%
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Export & Action Toolbar */}
                <div className="flex flex-wrap items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(selectedTask.id, "xlsx", "summary", selectedTask.taskNumber)
                    }
                    disabled={downloadingKey === `${selectedTask.id}-xlsx-summary`}
                    className="bg-ink text-paper hover:bg-signal transition-colors px-3.5 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>
                      {downloadingKey === `${selectedTask.id}-xlsx-summary`
                        ? "جارٍ التصدير..."
                        : "تحميل Excel (.xlsx)"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(selectedTask.id, "csv", "summary", selectedTask.taskNumber)
                    }
                    disabled={downloadingKey === `${selectedTask.id}-csv-summary`}
                    className="border border-graphite/25 bg-white hover:border-ink text-ink transition-colors px-3 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV (ملخص الفروقات)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(selectedTask.id, "csv", "detailed", selectedTask.taskNumber)
                    }
                    disabled={downloadingKey === `${selectedTask.id}-csv-detailed`}
                    className="border border-graphite/25 bg-white hover:border-ink text-ink transition-colors px-3 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV (سجل القراءات)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="border border-graphite/25 bg-white hover:border-ink text-ink transition-colors px-3 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة / PDF</span>
                  </button>

                  {(selectedTask.status === "PENDING_REVIEW" ||
                    selectedTask.status === "NEEDS_RECOUNT") && (
                    <button
                      type="button"
                      onClick={() => handleApproveTask(selectedTask.id)}
                      disabled={approvingTask}
                      className="bg-good text-white hover:opacity-90 transition-opacity px-3.5 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{approvingTask ? "جارٍ الاعتماد..." : "اعتماد الجرد"}</span>
                    </button>
                  )}

                  {!selectedTask.settledAt &&
                    selectedTask.status !== "NEEDS_RECOUNT" &&
                    totals.flaggedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowRecountModal(true)}
                        className="border border-warn/40 bg-warn/10 text-warn hover:bg-warn hover:text-white transition-colors px-3.5 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>طلب إعادة عد ({formatNumber(totals.flaggedCount)})</span>
                      </button>
                    )}

                  {isAdmin &&
                    !selectedTask.settledAt &&
                    selectedTask.phase === "COMPLETED" && (
                      <button
                        type="button"
                        onClick={() => setShowSettleModal(true)}
                        className="bg-signal text-paper hover:bg-ink transition-colors px-3.5 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Scale className="w-3.5 h-3.5" />
                        <span>تسوية الأرصدة</span>
                      </button>
                    )}
                </div>
              </div>

              {/* 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="border border-graphite/15 rounded-sm bg-canvas p-3.5">
                  <div className="text-xs text-graphite/65 font-medium">الأصناف المجرودة</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-ink mt-1">
                    {formatNumber(totals.totalItems)}
                  </div>
                  <div className="text-[11px] text-graphite/60 mt-1">
                    إجمالي القراءات: {formatNumber(totals.totalRecords)} · لم تُجرد: {formatNumber(totals.unscannedCount)}
                  </div>
                </div>

                <div className="border border-graphite/15 rounded-sm bg-canvas p-3.5">
                  <div className="text-xs text-graphite/65 font-medium">الرصيد الفعلي مقابل النظري</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-ink mt-1">
                    {formatNumber(totals.totalCountedQty)}
                    <span className="text-xs font-normal text-graphite/55">
                      {" "}
                      / {formatNumber(totals.totalSystemQty)}
                    </span>
                  </div>
                  <div className="text-[11px] text-graphite/60 mt-1">بالوحدة الأساسية</div>
                </div>

                <div className="border border-graphite/15 rounded-sm bg-canvas p-3.5">
                  <div className="text-xs text-graphite/65 font-medium">صافي الفروقات</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                      totals.totalVarianceQty === 0
                        ? "text-good"
                        : totals.totalVarianceQty < 0
                        ? "text-warn"
                        : "text-signal"
                    }`}
                  >
                    {totals.totalVarianceQty > 0 ? `+${formatNumber(totals.totalVarianceQty)}` : formatNumber(totals.totalVarianceQty)}
                  </div>
                  <div className="text-[11px] text-graphite/60 mt-1">
                    أصناف مطابقة: {formatNumber(totals.matchedCount)}
                    {Number(totals.totalVarianceValue) !== 0 && (
                      <span className="font-mono"> · القيمة: {formatNumber(totals.totalVarianceValue)}</span>
                    )}
                  </div>
                </div>

                <div className="border border-graphite/15 rounded-sm bg-canvas p-3.5">
                  <div className="text-xs text-graphite/65 font-medium">يتطلب مراجعة / التالف</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                      totals.flaggedCount > 0 ? "text-warn" : "text-good"
                    }`}
                  >
                    {formatNumber(totals.flaggedCount)}
                  </div>
                  <div className="text-[11px] text-graphite/60 mt-1">
                    قراءات تالفة: {formatNumber(totals.damagedRecordsCount)}
                  </div>
                </div>
              </div>

              {/* Sub-tabs: Summary vs Detailed Scans vs Unscanned Items vs Uploaded Photos */}
              <div className="space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
                  <div className="inline-flex flex-wrap border-b border-graphite/15 gap-4">
                    <button
                      type="button"
                      onClick={() => setPreviewTab("summary")}
                      className={`pb-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        previewTab === "summary"
                          ? "border-signal text-ink"
                          : "border-transparent text-graphite/60 hover:text-ink"
                      }`}
                    >
                      ملخص الأصناف والفروقات ({formatNumber(detail.summary?.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab("records")}
                      className={`pb-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        previewTab === "records"
                          ? "border-signal text-ink"
                          : "border-transparent text-graphite/60 hover:text-ink"
                      }`}
                    >
                      سجل القراءات التفصيلي ({formatNumber(detail.records?.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab("unscanned")}
                      className={`pb-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        previewTab === "unscanned"
                          ? "border-signal text-ink"
                          : "border-transparent text-graphite/60 hover:text-ink"
                      }`}
                    >
                      <PackageX className="w-3.5 h-3.5" />
                      <span>أصناف لم تُجرد ({formatNumber(detail.unscannedItems?.length)})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab("photos")}
                      className={`pb-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        previewTab === "photos"
                          ? "border-signal text-ink"
                          : "border-transparent text-graphite/60 hover:text-ink"
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>الصور المرفوعة ({formatNumber(photoRecords.length)})</span>
                    </button>
                  </div>

                  {previewTab === "summary" ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-graphite/45 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={summarySearch}
                          onChange={(e) => setSummarySearch(e.target.value)}
                          placeholder="بحث بالباركود أو الاسم أو الموقع..."
                          className="border border-graphite/20 rounded-sm pr-8 pl-3 py-1.5 text-xs bg-white focus:border-signal focus:outline-none w-full sm:w-56"
                        />
                      </div>

                      <select
                        value={summaryFilter}
                        onChange={(e) => setSummaryFilter(e.target.value as SummaryFilter)}
                        className="border border-graphite/20 rounded-sm px-2.5 py-1.5 text-xs bg-white focus:border-signal focus:outline-none"
                      >
                        <option value="ALL">كل الأصناف</option>
                        <option value="FLAGGED">فروقات تتجاوز الحد</option>
                        <option value="MATCHED">مطابق</option>
                        <option value="DAMAGED">يحتوي تالف</option>
                      </select>
                    </div>
                  ) : previewTab === "unscanned" ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-graphite/45 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={unscannedSearch}
                          onChange={(e) => setUnscannedSearch(e.target.value)}
                          placeholder="بحث في الأصناف غير المجرودة..."
                          className="border border-graphite/20 rounded-sm pr-8 pl-3 py-1.5 text-xs bg-white focus:border-signal focus:outline-none w-full sm:w-56"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownload(selectedTask.id, "csv", "unscanned", selectedTask.taskNumber)
                        }
                        disabled={downloadingKey === `${selectedTask.id}-csv-unscanned`}
                        className="border border-graphite/25 bg-white hover:border-ink text-ink transition-colors px-3 py-1.5 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV (أصناف لم تُجرد)</span>
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-graphite/45 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={recordSearch}
                        onChange={(e) => setRecordSearch(e.target.value)}
                        placeholder="بحث بالصنف أو الموظف أو الرف أو الملاحظات..."
                        className="border border-graphite/20 rounded-sm pr-8 pl-3 py-1.5 text-xs bg-white focus:border-signal focus:outline-none w-full sm:w-64"
                      />
                    </div>
                  )}
                </div>

                {previewTab === "summary" && (
                  <div className="border border-graphite/15 rounded-sm overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
                        <tr>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الصور</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">رمز المادة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الباركود</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">اسم الصنف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المواقع</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">النظري</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المجرود</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الفرق</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">النسبة %</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">التالف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المطابقة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-graphite/10">
                        {filteredSummary.map((s: any, idx: number) => {
                          const itemPhotos: any[] = Array.isArray(s.photos) ? s.photos : [];
                          return (
                            <tr
                              key={`${s.itemId || s.barcode}-${idx}`}
                              className={s.flaggedForRecount ? "bg-warn/4" : "hover:bg-graphite/5"}
                            >
                              <td className="px-3 py-2 whitespace-nowrap">
                                {itemPhotos.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => openPhotoGallery(itemPhotos[0].recordId)}
                                    className="group relative w-11 h-11 rounded-sm border border-graphite/25 overflow-hidden bg-canvas cursor-pointer hover:border-signal transition-colors block"
                                    title="معاينة صور هذا الصنف بالحجم الكامل"
                                  >
                                    <img
                                      src={itemPhotos[0].url}
                                      alt={s.name}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                    <span className="absolute inset-0 bg-ink/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                      <ZoomIn className="w-4 h-4" />
                                    </span>
                                    {itemPhotos.length > 1 && (
                                      <span className="absolute bottom-0.5 left-0.5 bg-ink/85 text-white font-mono text-[9px] px-1 rounded-xs">
                                        +{itemPhotos.length}
                                      </span>
                                    )}
                                  </button>
                                ) : (
                                  <span className="text-graphite/35 text-xs">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-graphite whitespace-nowrap">
                                {s.itemCode || "—"}
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-ink whitespace-nowrap">
                                {s.barcode}
                              </td>
                              <td className="px-3 py-2 font-medium text-ink min-w-[180px]">
                                <div>{s.name}</div>
                                {(s.category || s.supplier) && (
                                  <div className="text-[11px] text-graphite/55">
                                    {[s.category, s.supplier].filter(Boolean).join(" • ")}
                                  </div>
                                )}
                                {Array.isArray(s.notes) && s.notes.length > 0 && (
                                  <div className="text-[11px] text-signal mt-0.5 truncate max-w-[240px]" title={s.notes.join("؛ ")}>
                                    ملاحظات: {s.notes.join("؛ ")}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-xs text-graphite/80">
                                {s.locations?.join("، ") || "—"}
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(s.systemQty)}</td>
                              <td className="px-3 py-2 font-mono tabular-nums font-semibold text-ink">
                                {formatNumber(s.countedQty)}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono tabular-nums font-semibold ${
                                  s.varianceQty === 0
                                    ? "text-good"
                                    : s.varianceQty < 0
                                    ? "text-warn"
                                    : "text-signal"
                                }`}
                              >
                                {s.varianceQty > 0
                                  ? `+${formatNumber(s.varianceQty)}`
                                  : formatNumber(s.varianceQty)}
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums text-xs">
                                {Number(s.variancePct ?? 0).toFixed(1)}%
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums text-xs">
                                {Number(s.damagedQty) > 0 ? (
                                  <span className="text-warn font-semibold">{formatNumber(s.damagedQty)}</span>
                                ) : (
                                  "0"
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                {s.flaggedForRecount ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-warn">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>يتطلب إعادة عد</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-good">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>مطابق</span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}

                        {filteredSummary.length === 0 && (
                          <tr>
                            <td colSpan={11} className="px-4 py-8 text-center text-xs text-graphite/55">
                              {detail.summary?.length === 0
                                ? "لم تُسجّل قراءات جرد لهذه المهمة حتى الآن."
                                : "لا توجد أصناف مطابقة لبحث التصفية."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewTab === "records" && (
                  <div className="border border-graphite/15 rounded-sm overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
                        <tr>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الصورة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الباركود</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">اسم الصنف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الموظف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الموقع / الرف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الوحدة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الكمية بالوحدة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الكمية الأساسية</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الحالة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الملاحظات</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">وقت القراءة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-graphite/10">
                        {filteredRecords.map((rec: any) => (
                          <tr key={rec.id} className="hover:bg-graphite/5">
                            <td className="px-3 py-2 whitespace-nowrap">
                              {rec.photoUrl ? (
                                <button
                                  type="button"
                                  onClick={() => openPhotoGallery(rec.id)}
                                  className="group relative w-12 h-12 rounded-sm border border-graphite/25 overflow-hidden bg-canvas cursor-pointer hover:border-signal transition-colors block"
                                  title="معاينة الصورة بالحجم الكامل"
                                >
                                  <img
                                    src={rec.photoUrl}
                                    alt={rec.itemName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-ink/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <ZoomIn className="w-4 h-4" />
                                  </span>
                                </button>
                              ) : (
                                <span className="text-graphite/35 text-xs">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-xs text-ink whitespace-nowrap">
                              {rec.barcodeScanned}
                            </td>
                            <td className="px-3 py-2 font-medium text-ink min-w-[170px]">
                              {rec.itemName}
                            </td>
                            <td className="px-3 py-2 text-graphite whitespace-nowrap">
                              {rec.employeeName}
                            </td>
                            <td className="px-3 py-2 text-graphite/80 whitespace-nowrap">
                              {rec.locationLabel}
                            </td>
                            <td className="px-3 py-2 text-graphite/80 whitespace-nowrap">
                              {rec.unitName}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums">
                              {formatNumber(rec.qtyInUnit)}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums font-semibold text-ink">
                              {formatNumber(rec.qtyInBaseUnits)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {rec.condition === "DAMAGED" ? (
                                <span className="text-xs font-semibold text-warn">تالف</span>
                              ) : (
                                <span className="text-xs font-medium text-good">سليم</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs text-graphite/75 max-w-[180px] truncate" title={rec.notes || ""}>
                              {rec.notes || "—"}
                            </td>
                            <td className="px-3 py-2 text-xs text-graphite/70 whitespace-nowrap">
                              {formatDateTime(rec.deviceTimestamp)}
                            </td>
                          </tr>
                        ))}

                        {filteredRecords.length === 0 && (
                          <tr>
                            <td colSpan={11} className="px-4 py-8 text-center text-xs text-graphite/55">
                              {detail.records?.length === 0
                                ? "لا توجد قراءات مسجلة لهذه المهمة بعد."
                                : "لا توجد قراءات مطابقة لبحث التصفية."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewTab === "unscanned" && (
                  <div className="border border-graphite/15 rounded-sm overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-graphite/5 text-graphite/70 text-right border-b border-graphite/10">
                        <tr>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">رمز المادة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الباركود</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">اسم الصنف</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المستودع</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المورد</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">المجموعة</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">الرصيد النظري</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">السعر</th>
                          <th className="px-3 py-2 font-semibold whitespace-nowrap">القيمة الدفترية</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-graphite/10">
                        {filteredUnscanned.map((u: any) => (
                          <tr key={u.itemId} className="hover:bg-warn/4">
                            <td className="px-3 py-2 font-mono text-xs text-graphite whitespace-nowrap">
                              {u.itemCode || "—"}
                            </td>
                            <td className="px-3 py-2 font-mono text-xs text-ink whitespace-nowrap">
                              {u.barcode}
                            </td>
                            <td className="px-3 py-2 font-medium text-ink min-w-[180px]">
                              {u.name}
                            </td>
                            <td className="px-3 py-2 text-xs text-graphite/80 whitespace-nowrap">
                              {u.warehouseName || "عام"}
                            </td>
                            <td className="px-3 py-2 text-xs text-graphite/75 whitespace-nowrap">
                              {u.supplier || "—"}
                            </td>
                            <td className="px-3 py-2 text-xs text-graphite/75 whitespace-nowrap">
                              {u.category || "—"}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums font-bold text-warn whitespace-nowrap">
                              {formatNumber(u.systemQty)}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums text-xs whitespace-nowrap">
                              {u.price !== null && u.price !== undefined ? formatNumber(u.price) : "—"}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums text-xs font-semibold text-ink whitespace-nowrap">
                              {u.missingValue !== null && u.missingValue !== undefined
                                ? formatNumber(u.missingValue)
                                : "—"}
                            </td>
                          </tr>
                        ))}

                        {filteredUnscanned.length === 0 && (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center text-xs text-good font-medium">
                              {(detail.unscannedItems?.length || 0) === 0
                                ? "تم جرد جميع الأصناف المشمولة في نطاق هذه المهمة بالكامل."
                                : "لا توجد أصناف غير مجرودة مطابقة لعبارة البحث."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewTab === "photos" && (
                  <div>
                    {filteredPhotoRecords.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {filteredPhotoRecords.map((rec: any) => (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => openPhotoGallery(rec.id)}
                            className="group border border-graphite/15 rounded-sm bg-canvas overflow-hidden text-right hover:border-signal transition-colors cursor-pointer flex flex-col"
                          >
                            <div className="relative aspect-[4/3] w-full bg-white overflow-hidden border-b border-graphite/10">
                              <img
                                src={rec.photoUrl}
                                alt={rec.itemName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                              <span
                                className={`absolute top-2 right-2 text-[11px] font-bold px-2 py-0.5 rounded-sm ${
                                  rec.condition === "DAMAGED"
                                    ? "bg-warn text-white"
                                    : "bg-good text-white"
                                }`}
                              >
                                {rec.condition === "DAMAGED" ? "تالف" : "سليم"}
                              </span>
                              <span className="absolute inset-0 bg-ink/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                <span className="bg-ink/85 px-3 py-1.5 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5">
                                  <ZoomIn className="w-4 h-4" />
                                  <span>معاينة وتكبير</span>
                                </span>
                              </span>
                            </div>

                            <div className="p-3 space-y-1 flex-1 w-full">
                              <div className="font-bold text-xs text-ink truncate">{rec.itemName}</div>
                              <div className="font-mono text-[11px] text-graphite/70">{rec.barcodeScanned}</div>
                              <div className="text-[11px] text-graphite/70 flex items-center justify-between gap-2 pt-1">
                                <span className="truncate">{rec.employeeName}</span>
                                <span className="font-mono text-signal font-semibold shrink-0">
                                  {formatNumber(rec.qtyInUnit)} {rec.unitName}
                                </span>
                              </div>
                              <div className="text-[10px] text-graphite/55 flex items-center justify-between gap-2">
                                <span className="truncate">الموقع: {rec.locationLabel}</span>
                                <span className="shrink-0">{formatDateTime(rec.deviceTimestamp)}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="border border-graphite/15 rounded-sm py-12 px-4 text-center text-xs text-graphite/55 space-y-2">
                        <Camera className="w-7 h-7 mx-auto text-graphite/35" />
                        <div>
                          {photoRecords.length === 0
                            ? "لم يقم الموظفون برفع أي صور ضمن قراءات هذه المهمة."
                            : "لا توجد صور مطابقة لعبارة البحث."}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {showSettleModal && selectedTask && totals && (
        <div className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-[100] flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-white rounded-sm border border-graphite/20 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-graphite/10 pb-3">
              <div className="flex items-center gap-2.5 text-signal">
                <Scale className="w-5 h-5" />
                <h3 className="font-display font-bold text-base text-ink">تأكيد تسوية الأرصدة الدفترية</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettleModal(false)}
                disabled={settlingTask}
                className="text-graphite/50 hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-canvas p-3.5 rounded-sm border border-graphite/15 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-graphite/65">رقم المهمة:</span>
                <span className="font-mono font-bold text-ink">{selectedTask.taskNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-graphite/65">الأصناف التي ستُحدَّث أرصدتها الفعلية:</span>
                <span className="font-mono font-bold text-good">{formatNumber(totals.totalItems)} صنف</span>
              </div>
              <div className="flex justify-between">
                <span className="text-graphite/65">الأصناف غير المجرودة في النطاق:</span>
                <span className="font-mono font-bold text-warn">{formatNumber(totals.unscannedCount)} صنف</span>
              </div>
            </div>

            {Number(totals.unscannedCount) > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-sm border border-warn/25 bg-warn/5 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={zeroUnscannedOnSettle}
                  onChange={(e) => setZeroUnscannedOnSettle(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-ink leading-relaxed">
                  <strong>تصفير أرصدة الأصناف غير المجرودة</strong> ({formatNumber(totals.unscannedCount)} صنف لم يُمسح في هذه المهمة) وتحويل رصيدها النظري إلى 0.
                </span>
              </label>
            )}

            <p className="text-xs text-graphite/75 leading-relaxed">
              سيقوم النظام باعتماد المهمة وتحديث حقل <strong>الرصيد النظري</strong> لكل صنف مجرود بالكمية الفعلية المحتسبة. لا يمكن التراجع عن التسوية بعد تنفيذها.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/10">
              <button
                type="button"
                onClick={() => setShowSettleModal(false)}
                disabled={settlingTask}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmSettle}
                disabled={settlingTask}
                className="bg-signal hover:bg-ink text-paper px-5 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {settlingTask ? "جارٍ التسوية..." : "اعتماد وتسوية الأرصدة"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showRecountModal && selectedTask && totals && (
        <div className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-[100] flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <form
            onSubmit={handleConfirmRequestRecount}
            className="bg-white rounded-sm border border-graphite/20 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-graphite/10 pb-3">
              <div className="flex items-center gap-2 text-warn">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display font-bold text-base text-ink">إرسال طلب إعادة عد للموظفين</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRecountModal(false)}
                disabled={requestingRecount}
                className="text-graphite/50 hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-graphite/75 leading-relaxed">
              سيتم تحويل حالة المهمة <span className="font-mono font-bold text-ink">{selectedTask.taskNumber}</span> إلى{" "}
              <strong className="text-warn">تحتاج إعادة عد</strong>، وسيظهر تبويب خاص للموظف بالأصناف المتجاوزة للحد ({formatNumber(totals.flaggedCount)} صنف) لمراجعتها.
            </p>

            <div>
              <label className="block text-xs font-semibold text-graphite/75 mb-1">ملاحظة أو توجيه للموظف (اختياري)</label>
              <textarea
                value={recountNote}
                onChange={(e) => setRecountNote(e.target.value)}
                placeholder="مثال: يرجى إعادة التحقق من الرفوف العلوية لأصناف المشروبات..."
                className="w-full border border-graphite/25 rounded-sm p-2.5 text-xs h-20 focus:border-signal focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/10">
              <button
                type="button"
                onClick={() => setShowRecountModal(false)}
                disabled={requestingRecount}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={requestingRecount}
                className="bg-warn hover:bg-ink text-paper px-5 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {requestingRecount ? "جارٍ الإرسال..." : "تأكيد وإرسال الطلب"}
              </button>
            </div>
          </form>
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
