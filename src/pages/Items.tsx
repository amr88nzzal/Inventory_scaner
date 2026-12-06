import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Database, Download, Lock, Pencil, Plus, Printer, Search, Trash2, Upload, X } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import BarcodePrintModal, { BarcodeLabelItem } from "../components/BarcodePrintModal";

const PAGE_SIZE = 100;

export default function Items() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const [importResult, setImportResult] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showDbImport, setShowDbImport] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [itemToDelete, setItemToDelete] = useState<any | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [printLabels, setPrintLabels] = useState<{ title: string; labels: BarcodeLabelItem[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    try {
      const [itemList, whList] = await Promise.all([
        api.listItems().catch(() => []),
        api.listWarehouses().catch(() => []),
      ]);
      setItems(Array.isArray(itemList) ? itemList : []);
      setWarehouses(Array.isArray(whList) ? whList : []);
    } catch (err: any) {
      console.error(err);
      setItems([]);
      setWarehouses([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(() => {
    return Array.from(new Set(items.map((it) => it.category).filter(Boolean))).sort() as string[];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (categoryFilter && it.category !== categoryFilter) return false;
      if (!q) return true;
      const unitBarcodeMatch = Array.isArray(it.units)
        ? it.units.some((u: any) => (u.barcode || "").toLowerCase().includes(q))
        : false;
      return (
        (it.name || "").toLowerCase().includes(q) ||
        (it.barcode || "").toLowerCase().includes(q) ||
        (it.itemCode || "").toLowerCase().includes(q) ||
        (it.supplier || "").toLowerCase().includes(q) ||
        unitBarcodeMatch
      );
    });
  }, [items, searchQuery, categoryFilter]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [searchQuery, categoryFilter]);

  const visibleItems = filteredItems.slice(0, visibleLimit);

  function downloadSampleCsv() {
    const csvContent =
      "الباركود;الاسم;المورد;المجموعة/الفئة;الرصيد النظري;الوحدة الأساسية;رمز المادة;وحدة التعبئة;معامل التعبئة;باركود التعبئة;وحدة التعبئة 2;معامل التعبئة 2;باركود التعبئة 2\n" +
      "6281034904807;مياه معدنية طبيعية 330 مل;مصنع مياه الهناء;المشروبات والعصائر;150;عبوة;2055;صندوق;24;6281034904999;;;\n" +
      "6253005320152;بسكويت شوكولاتة 200 غرام;شركة الغذاء العربي;البسكويت والحلويات;32;قطعة;1011;عبوة;6;6253005320888;صندوق;24;6253005320999\n" +
      "6281034911522;عصير برتقال طبيعي 1 لتر;مصنع مياه الهناء;المشروبات والعصائر;32;علبة;2056;كرتونة;12;6281034911999;;;";

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "sample_items.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleClearAll() {
    if (!isAdmin) return;
    setClearingAll(true);
    try {
      await api.clearItems();
      setImportResult({
        type: "success",
        text: "تم تفريغ وحذف جميع الأصناف والوحدات من النظام بنجاح. يمكنك الآن استيراد ملف جديد.",
      });
      setShowClearConfirm(false);
      load();
    } catch (err: any) {
      setImportResult({
        type: "error",
        text: "حدث خطأ أثناء حذف الأصناف: " + (err.message || "خطأ غير معروف"),
      });
    } finally {
      setClearingAll(false);
    }
  }

  async function handleDeleteItemConfirm() {
    if (!isAdmin || !itemToDelete) return;
    setDeletingItem(true);
    try {
      await api.deleteItem(itemToDelete.id);
      setImportResult({
        type: "success",
        text: `تم حذف الصنف (${itemToDelete.name}) نهائياً من النظام.`,
      });
      setItemToDelete(null);
      load();
    } catch (err: any) {
      setImportResult({
        type: "error",
        text: "حدث خطأ أثناء حذف الصنف: " + (err.message || "خطأ غير معروف"),
      });
    } finally {
      setDeletingItem(false);
    }
  }

  async function handleCsvChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (!isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      const result = await api.importItemsCsv(file, selectedWarehouseId || undefined);
      setImportResult({
        type: "success",
        text: `تم استيراد ${result.imported.toLocaleString("en-US")} صنف بنجاح من أصل ${result.results.length.toLocaleString("en-US")} سجل في الملف.`,
      });
      load();
    } catch (err: any) {
      setImportResult({
        type: "error",
        text: `فشل الاستيراد: ${err.message}`,
      });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleExportItemsCsv() {
    setExportingCsv(true);
    setImportResult(null);
    try {
      await api.exportItemsCsv();
    } catch (err: any) {
      setImportResult({
        type: "error",
        text: err?.message || "تعذر تصدير ملف الأصناف.",
      });
    } finally {
      setExportingCsv(false);
    }
  }

  function openBatchBarcodePrint() {
    const batch = filteredItems.slice(0, 60);
    if (batch.length === 0) return;
    setPrintLabels({
      title: `طباعة ملصقات الباركود (${batch.length} صنف)`,
      labels: batch.map((it) => ({
        code: it.barcode,
        title: it.name,
        subtitle: it.itemCode ? `رمز: ${it.itemCode}` : it.category || undefined,
        price: it.price,
      })),
    });
  }

  return (
    <div className="flex flex-col space-y-4">
      {/* Header & Action Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink">الأصناف والمنتجات</h1>
            <span className="text-xs font-mono text-graphite/65 tabular-nums">
              · {items.length.toLocaleString("en-US")} صنف
            </span>
          </div>
          <p className="text-xs text-graphite/65 mt-1">
            {isAdmin ? "استعراض وتحديث قاعدة بيانات أصناف ومواد الجرد" : "استعراض دليل أصناف ومواد النظام (عرض فقط)"}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="text-signal hover:underline text-xs font-semibold mt-1.5 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل ملف مثال CSV المعتمد للأصناف</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <>
              {warehouses.length > 0 && (
                <div className="flex items-center gap-1.5 bg-white border border-graphite/25 rounded-sm px-2.5 py-2 text-xs">
                  <span className="text-graphite/65 font-semibold whitespace-nowrap">المستودع:</span>
                  <select
                    value={selectedWarehouseId}
                    onChange={(e) => setSelectedWarehouseId(e.target.value)}
                    className="bg-transparent text-ink font-semibold focus:outline-none cursor-pointer"
                  >
                    <option value="">عام / غير محدد</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="bg-signal text-paper px-4 py-2 rounded-sm text-xs sm:text-sm hover:bg-ink transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة صنف</span>
              </button>

              <label
                className={`bg-ink text-paper px-4 py-2 rounded-sm text-xs sm:text-sm cursor-pointer hover:bg-signal transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  importing ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? "جارٍ الاستيراد..." : "استيراد CSV"}</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv"
                  disabled={importing}
                  className="hidden"
                  onChange={handleCsvChange}
                />
              </label>

              <button
                type="button"
                onClick={() => setShowDbImport((v) => !v)}
                className="border border-graphite/25 bg-white px-4 py-2 rounded-sm text-xs sm:text-sm hover:border-signal transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Database className="w-4 h-4 text-graphite/70" />
                <span>استيراد من قاعدة بيانات</span>
              </button>

              {items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleExportItemsCsv}
                    disabled={exportingCsv}
                    className="border border-graphite/25 bg-white px-3.5 py-2 rounded-sm text-xs sm:text-sm hover:border-signal transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 text-graphite/70" />
                    <span>{exportingCsv ? "جارٍ التصدير..." : "تصدير CSV"}</span>
                  </button>

                  {filteredItems.length > 0 && (
                    <button
                      type="button"
                      onClick={openBatchBarcodePrint}
                      className="border border-graphite/25 bg-white px-3.5 py-2 rounded-sm text-xs sm:text-sm hover:border-signal transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      title="طباعة ملصقات باركود للأصناف الظاهرة (حتى 60 ملصق)"
                    >
                      <Printer className="w-4 h-4 text-graphite/70" />
                      <span>طباعة باركود</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(true)}
                    className="bg-warn/10 text-warn border border-warn/25 hover:bg-warn hover:text-paper px-4 py-2 rounded-sm text-xs sm:text-sm transition-colors font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>حذف جميع الأصناف</span>
                  </button>
                </>
              )}
            </>
          ) : (
            <div className="bg-white text-graphite/70 text-xs px-3 py-2 rounded-sm border border-graphite/20 font-medium inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>صلاحيات الاستيراد والتعديل مقتصرة على المشرف الإداري</span>
            </div>
          )}
        </div>
      </div>

      {importResult && (
        <div
          className={`text-xs rounded-sm px-3 py-2.5 flex items-center justify-between border font-medium ${
            importResult.type === "success"
              ? "text-good bg-good/10 border-good/25"
              : "text-warn bg-warn/10 border-warn/25"
          }`}
        >
          <span>{importResult.text}</span>
          <button
            type="button"
            onClick={() => setImportResult(null)}
            className="text-graphite/60 hover:text-ink font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isAdmin && showDbImport && (
        <DbImportPanel
          warehouses={warehouses}
          selectedWarehouseId={selectedWarehouseId}
          onDone={() => {
            setShowDbImport(false);
            load();
          }}
        />
      )}

      {/* Search & Category Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white border border-graphite/15 rounded-sm p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-graphite/45 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالاسم أو الباركود أو رمز المادة أو المورد..."
            className="w-full border border-graphite/20 rounded-sm pr-9 pl-8 py-1.5 text-sm focus:border-signal outline-none bg-canvas/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-graphite/45 hover:text-ink cursor-pointer"
              aria-label="مسح البحث"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="border border-graphite/20 rounded-sm px-3 py-1.5 text-xs font-semibold bg-white focus:border-signal outline-none"
            >
              <option value="">كل المجموعات ({categories.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
          <span className="text-xs text-graphite/60 font-mono tabular-nums whitespace-nowrap">
            عرض {visibleItems.length.toLocaleString("en-US")} من {filteredItems.length.toLocaleString("en-US")}
          </span>
        </div>
      </div>

      {/* Table Container */}
      <div className="border border-graphite/15 rounded-sm bg-white overflow-hidden">
        <div className="overflow-x-auto max-h-[calc(100vh-21rem)] overflow-y-auto">
          <table className="w-full text-sm border-collapse min-w-[900px]">
            <thead className="bg-canvas text-graphite/75 text-right sticky top-0 z-10 border-b border-graphite/15 text-xs">
              <tr>
                <th className="px-4 py-2.5 font-semibold">رمز المادة</th>
                <th className="px-4 py-2.5 font-semibold">الباركود</th>
                <th className="px-4 py-2.5 font-semibold">اسم الصنف</th>
                <th className="px-4 py-2.5 font-semibold">المستودع</th>
                <th className="px-4 py-2.5 font-semibold">المورد</th>
                <th className="px-4 py-2.5 font-semibold">المجموعة / الفئة</th>
                <th className="px-4 py-2.5 font-semibold text-center">السعر</th>
                <th className="px-4 py-2.5 font-semibold text-center">الرصيد النظري</th>
                <th className="px-4 py-2.5 font-semibold">الوحدات وباركود التعبئة</th>
                {isAdmin && <th className="px-4 py-2.5 font-semibold text-center">الإجراءات</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite/10">
              {loading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={isAdmin ? 10 : 9} className="px-4 py-3">
                      <div className="h-4 bg-graphite/10 rounded-sm w-full" />
                    </td>
                  </tr>
                ))}

              {!loading &&
                visibleItems.map((it) => (
                  <tr key={it.id} className="hover:bg-graphite/5 transition-colors">
                    <td className="px-4 py-2.5 font-mono font-semibold text-signal text-xs">{it.itemCode || "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-graphite/80">{it.barcode}</td>
                    <td className="px-4 py-2.5 font-medium text-ink">{it.name}</td>
                    <td className="px-4 py-2.5 text-xs">
                      {it.warehouse?.name ? (
                        <span className="text-signal font-semibold">{it.warehouse.name}</span>
                      ) : (
                        <span className="text-graphite/45">عام</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-graphite/70 text-xs">{it.supplier || "—"}</td>
                    <td className="px-4 py-2.5 text-graphite/75 text-xs">{it.category || "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-center tabular-nums text-graphite/80">
                      {it.price != null ? Number(it.price).toFixed(2) : "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-ink text-center tabular-nums">{it.systemQty}</td>
                    <td className="px-4 py-2.5 text-xs text-graphite/75">
                      <div className="flex flex-wrap gap-1.5">
                        {it.units?.map((u: any, idx: number) => (
                          <span
                            key={u.id || idx}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs border text-[11px] ${
                              u.isBase
                                ? "bg-canvas border-graphite/15 text-ink"
                                : "bg-signal/5 border-signal/20 text-ink"
                            }`}
                          >
                            <span>
                              {u.unitName} ({u.qtyPerUnit})
                            </span>
                            {u.barcode && (
                              <span className="font-mono text-[10px] text-signal font-semibold">
                                · {u.barcode}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintLabels({
                                title: `ملصق باركود: ${it.name}`,
                                labels: [
                                  {
                                    code: it.barcode,
                                    title: it.name,
                                    subtitle: it.itemCode ? `رمز: ${it.itemCode}` : it.category || undefined,
                                    price: it.price,
                                  },
                                ],
                              })
                            }
                            className="text-graphite/70 hover:text-ink text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="طباعة باركود الصنف"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-graphite/20">|</span>
                          <button
                            type="button"
                            onClick={() => setEditingItem(it)}
                            className="text-signal hover:underline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                          <span className="text-graphite/20">|</span>
                          <button
                            type="button"
                            onClick={() => setItemToDelete(it)}
                            className="text-warn hover:underline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}

              {!loading && filteredItems.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 10 : 9} className="px-4 py-12 text-center text-graphite/55 text-sm">
                    {items.length === 0
                      ? "لا توجد أصناف مسجلة بعد. قم باستيراد ملف CSV للبدء."
                      : "لا توجد أصناف تطابق معايير البحث الحالية."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!loading && visibleLimit < filteredItems.length && (
          <div className="border-t border-graphite/10 bg-canvas/60 px-4 py-3 flex items-center justify-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
              className="px-4 py-1.5 border border-graphite/25 bg-white hover:border-signal rounded-sm text-xs font-semibold text-ink cursor-pointer transition-colors"
            >
              عرض المزيد ({(filteredItems.length - visibleLimit).toLocaleString("en-US")} متبقي)
            </button>
          </div>
        )}
      </div>

      {isAdmin && showCreateModal && (
        <ItemFormModal
          warehouses={warehouses}
          defaultWarehouseId={selectedWarehouseId}
          onClose={() => setShowCreateModal(false)}
          onSaved={() => {
            setShowCreateModal(false);
            load();
          }}
        />
      )}

      {isAdmin && editingItem && (
        <ItemFormModal
          item={editingItem}
          warehouses={warehouses}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
            load();
          }}
        />
      )}

      {/* Delete Item Modal */}
      {isAdmin && itemToDelete && (
        <div className="fixed inset-0 bg-ink/75 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-white rounded-sm border border-warn/30 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3 text-warn">
              <div className="w-10 h-10 rounded-sm bg-warn/10 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-ink">تأكيد حذف الصنف</h3>
                <p className="text-xs text-graphite/60">حذف نهائي للصنف وبياناته من النظام</p>
              </div>
            </div>

            <div className="bg-canvas p-3 rounded-sm border border-graphite/15 text-xs space-y-1">
              <div className="font-bold text-ink text-sm truncate">{itemToDelete.name}</div>
              <div className="text-graphite/70 font-mono text-xs">الباركود: {itemToDelete.barcode}</div>
              <div className="text-graphite/60 text-xs">الرصيد النظري: {itemToDelete.systemQty}</div>
            </div>

            <p className="text-xs text-graphite/80 font-medium">هل أنت متأكد من رغبتك في حذف هذا الصنف نهائياً؟</p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-graphite/15">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={deletingItem}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteItemConfirm}
                disabled={deletingItem}
                className="bg-warn hover:bg-ink text-paper px-4 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer"
              >
                {deletingItem ? "جارٍ الحذف..." : "نعم، حذف الصنف"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Items Modal */}
      {isAdmin && showClearConfirm && (
        <div className="fixed inset-0 bg-ink/80 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in" dir="rtl">
          <div className="bg-white rounded-sm border border-warn shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-warn">
              <div className="w-11 h-11 rounded-sm bg-warn/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-ink">تحذير: تفريغ وحذف جميع الأصناف</h3>
                <p className="text-xs text-graphite/60">سيقوم هذا الإجراء بحذف جميع الأصناف والوحدات من النظام</p>
              </div>
            </div>

            <div className="bg-warn/10 p-3.5 rounded-sm border border-warn/25 text-xs text-warn font-semibold space-y-1 leading-relaxed">
              <p>سيتم مسح جدول الأصناف بالكامل لتتمكن من إعادة الاستيراد النظيف من ملف CSV وتفادي أي تعارض بالباركود القديم.</p>
              <p>لا يمكن التراجع عن هذا الإجراء بعد تنفيذه.</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-graphite/15">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                disabled={clearingAll}
                className="px-4 py-2 text-xs font-semibold border border-graphite/25 rounded-sm hover:bg-graphite/5 cursor-pointer"
              >
                تراجع وإلغاء
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={clearingAll}
                className="bg-warn hover:bg-ink text-paper px-5 py-2 rounded-sm text-xs font-semibold transition-colors cursor-pointer"
              >
                {clearingAll ? "جارٍ التفريغ والحذف..." : "تأكيد حذف جميع الأصناف"}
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

interface UnitDraft {
  unitName: string;
  qtyPerUnit: number;
  isBase: boolean;
  barcode: string;
}

function ItemFormModal({
  item,
  warehouses,
  defaultWarehouseId = "",
  onClose,
  onSaved,
}: {
  item?: any;
  warehouses: any[];
  defaultWarehouseId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(item?.id);
  const [form, setForm] = useState({
    name: item?.name || "",
    supplier: item?.supplier || "",
    category: item?.category || "",
    itemCode: item?.itemCode || "",
    barcode: item?.barcode || "",
    price: item?.price != null ? String(item.price) : "",
    systemQty: item?.systemQty !== undefined ? item.systemQty : 0,
    warehouseId: item?.warehouseId || defaultWarehouseId || "",
  });

  const [units, setUnits] = useState<UnitDraft[]>(() => {
    if (Array.isArray(item?.units) && item.units.length > 0) {
      return item.units.map((u: any) => ({
        unitName: u.unitName || "قطعة",
        qtyPerUnit: Number(u.qtyPerUnit) || 1,
        isBase: Boolean(u.isBase),
        barcode: u.barcode || "",
      }));
    }
    return [{ unitName: "قطعة", qtyPerUnit: 1, isBase: true, barcode: "" }];
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addPackagingUnit() {
    setUnits((prev) => [
      ...prev,
      { unitName: "صندوق", qtyPerUnit: 24, isBase: false, barcode: "" },
    ]);
  }

  function updateUnit(idx: number, patch: Partial<UnitDraft>) {
    setUnits((prev) =>
      prev.map((u, i) => {
        if (i !== idx) {
          return patch.isBase ? { ...u, isBase: false } : u;
        }
        return { ...u, ...patch };
      })
    );
  }

  function removeUnit(idx: number) {
    setUnits((prev) => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter((_, i) => i !== idx);
      if (!filtered.some((u) => u.isBase)) {
        filtered[0] = { ...filtered[0], isBase: true };
      }
      return filtered;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const sanitizedUnits = units
      .map((u) => ({
        unitName: u.unitName.trim(),
        qtyPerUnit: Number(u.qtyPerUnit),
        isBase: u.isBase,
        barcode: u.barcode.trim() || null,
      }))
      .filter((u) => u.unitName.length > 0 && u.qtyPerUnit > 0);

    if (sanitizedUnits.length === 0) {
      setError("يرجى تعريف وحدة قياس واحدة صالحة على الأقل.");
      setSaving(false);
      return;
    }

    if (!sanitizedUnits.some((u) => u.isBase)) {
      sanitizedUnits[0].isBase = true;
    }

    const seenUnitBarcodes = new Set<string>();
    const mainBarcode = form.barcode.trim();
    for (const u of sanitizedUnits) {
      if (!u.isBase && u.barcode && u.barcode === mainBarcode) {
        setError(`باركود وحدة (${u.unitName}) يطابق الباركود الأساسي للصنف — يرجى إدخال باركود مختلف لكل وحدة تعبئة.`);
        setSaving(false);
        return;
      }
      if (u.barcode) {
        if (seenUnitBarcodes.has(u.barcode)) {
          setError(`الباركود (${u.barcode}) مكرر بين وحدات هذا الصنف — يرجى تخصيص باركود مستقل لكل وحدة.`);
          setSaving(false);
          return;
        }
        seenUnitBarcodes.add(u.barcode);
      }
    }

    const parsedPrice = form.price.trim() === "" ? null : Number(form.price);
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setError("يرجى إدخال سعر صالح (أكبر من أو يساوي صفر).");
      setSaving(false);
      return;
    }

    try {
      if (isEdit) {
        await api.updateItem(item.id, {
          name: form.name.trim(),
          supplier: form.supplier.trim() || null,
          category: form.category.trim() || null,
          itemCode: form.itemCode.trim() || null,
          barcode: form.barcode.trim(),
          price: parsedPrice,
          systemQty: Number(form.systemQty) || 0,
          warehouseId: form.warehouseId || null,
          units: sanitizedUnits,
        });
      } else {
        await api.createItem({
          name: form.name.trim(),
          supplier: form.supplier.trim() || undefined,
          category: form.category.trim() || undefined,
          itemCode: form.itemCode.trim() || undefined,
          barcode: form.barcode.trim(),
          price: parsedPrice ?? undefined,
          systemQty: Number(form.systemQty) || 0,
          warehouseId: form.warehouseId || undefined,
          units: sanitizedUnits,
        });
      }
      onSaved();
    } catch (err: any) {
      setError(err.message || "حدث خطأ أثناء حفظ بيانات الصنف");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-ink/50 backdrop-blur-xs flex items-center justify-center z-50 p-4" dir="rtl">
      <div className="bg-white rounded-sm border border-graphite/20 shadow-xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto animate-fade-in">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-graphite/10">
          <h3 className="font-display text-lg font-bold text-ink">
            {isEdit ? "تعديل بيانات الصنف والوحدات" : "إضافة صنف جديد"}
          </h3>
          <button type="button" onClick={onClose} className="text-graphite/50 hover:text-ink cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        {error && <div className="mb-4 text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm px-3 py-2">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-graphite/70 mb-1">اسم الصنف *</label>
            <input
              type="text"
              required
              className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">الرصيد النظري</label>
              <input
                type="number"
                step="any"
                required
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono font-bold text-signal focus:border-signal outline-none"
                value={form.systemQty}
                onChange={(e) => setForm({ ...form, systemQty: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">السعر (للوحدة الأساسية)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono focus:border-signal outline-none"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">المستودع</label>
              <select
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none bg-white"
                value={form.warehouseId}
                onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
              >
                <option value="">عام / غير محدد</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">رمز المادة المستودعي</label>
              <input
                type="text"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono focus:border-signal outline-none"
                value={form.itemCode}
                onChange={(e) => setForm({ ...form, itemCode: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">الباركود الأساسي *</label>
              <input
                type="text"
                required
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono focus:border-signal outline-none"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">المورد</label>
              <input
                type="text"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-graphite/70 mb-1">المجموعة / الفئة</label>
              <input
                type="text"
                className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm focus:border-signal outline-none"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </div>
          </div>

          {/* Multi-unit & Packaging Barcodes Section */}
          <div className="border border-graphite/15 rounded-sm bg-canvas p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-ink">وحدات القياس وباركود كل وحدة (عبوة، صندوق...)</h4>
                <p className="text-[11px] text-graphite/60">
                  عرّف الوحدة الأساسية (مثل عبوة = 1) وأضف وحدات التعبئة (مثل صندوق = 24 عبوة) مع باركود خاص بكل وحدة للتعرف التلقائي عند المسح.
                </p>
              </div>
              <button
                type="button"
                onClick={addPackagingUnit}
                className="bg-ink text-paper hover:bg-signal transition-colors px-2.5 py-1.5 rounded-sm text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة وحدة تعبئة</span>
              </button>
            </div>

            <div className="space-y-2">
              {units.map((u, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white border border-graphite/15 rounded-sm p-2.5">
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] text-graphite/65 mb-0.5">اسم الوحدة *</label>
                    <input
                      type="text"
                      required
                      value={u.unitName}
                      onChange={(e) => updateUnit(idx, { unitName: e.target.value })}
                      placeholder={u.isBase ? "عبوة / قطعة..." : "صندوق / كرتونة..."}
                      className="w-full border border-graphite/25 rounded-sm px-2 py-1 text-xs font-semibold focus:border-signal outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] text-graphite/65 mb-0.5">كم تساوي من الأساسية</label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      disabled={u.isBase}
                      value={u.isBase ? 1 : u.qtyPerUnit}
                      onChange={(e) => updateUnit(idx, { qtyPerUnit: parseFloat(e.target.value) || 1 })}
                      className="w-full border border-graphite/25 rounded-sm px-2 py-1 text-xs font-mono text-center focus:border-signal outline-none disabled:bg-canvas"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] text-graphite/65 mb-0.5">
                      {u.isBase ? "باركود الوحدة (اختياري)" : "باركود التعبئة الخاص (اختياري)"}
                    </label>
                    <input
                      type="text"
                      value={u.barcode}
                      onChange={(e) => updateUnit(idx, { barcode: e.target.value })}
                      placeholder={u.isBase ? (form.barcode || "الباركود الأساسي افتراضياً") : "مثال: باركود الصندوق..."}
                      className="w-full border border-graphite/25 rounded-sm px-2 py-1 text-xs font-mono focus:border-signal outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-1.5 sm:pt-3">
                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-graphite cursor-pointer" title="وحدة أساسية">
                      <input
                        type="radio"
                        name="baseUnit"
                        checked={u.isBase}
                        onChange={() => updateUnit(idx, { isBase: true, qtyPerUnit: 1 })}
                      />
                      <span>أساسية</span>
                    </label>
                    {units.length > 1 && !u.isBase && (
                      <button
                        type="button"
                        onClick={() => removeUnit(idx)}
                        className="text-warn hover:bg-warn/10 p-1 rounded-sm cursor-pointer"
                        title="حذف الوحدة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-4 border-t border-graphite/10 mt-6 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-graphite/25 rounded-sm text-sm text-graphite/75 hover:bg-graphite/5 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-ink text-paper rounded-sm text-sm hover:bg-signal transition-colors disabled:opacity-50 cursor-pointer font-semibold"
            >
              {saving ? "جارٍ الحفظ..." : isEdit ? "حفظ التعديلات" : "إضافة الصنف"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DbImportPanel({
  warehouses: _warehouses,
  selectedWarehouseId,
  onDone,
}: {
  warehouses: any[];
  selectedWarehouseId?: string;
  onDone: () => void;
}) {
  const [dbType, setDbType] = useState<"postgres" | "mysql">("postgres");
  const [connectionString, setConnectionString] = useState("");
  const [query, setQuery] = useState("SELECT barcode, name, price, qty FROM products");
  const [mapping, setMapping] = useState({ barcode: "barcode", name: "name", price: "price", systemQty: "qty" });
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleRun() {
    setRunning(true);
    setResult(null);
    try {
      const res = await api.importItemsFromDatabase({
        dbType,
        connectionString,
        query,
        columnMapping: mapping,
        warehouseId: selectedWarehouseId || undefined,
      });
      setResult(`تم استيراد ${res.imported} صنف من أصل ${res.results.length}`);
      onDone();
    } catch (err: any) {
      setResult(`فشل: ${err.message}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="border border-graphite/15 rounded-sm bg-white p-5">
      <div className="font-semibold mb-1 text-ink">استيراد مباشر من قاعدة بيانات خارجية</div>
      <div className="text-xs text-graphite/65 mb-4">يُسمح فقط باستعلامات SELECT — لن يتم قبول أي استعلام تعديل أو حذف.</div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-graphite/65 mb-1">نوع القاعدة</label>
          <select
            className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm mb-3 bg-white"
            value={dbType}
            onChange={(e) => setDbType(e.target.value as any)}
          >
            <option value="postgres">PostgreSQL</option>
            <option value="mysql">MySQL</option>
          </select>

          <label className="block text-xs text-graphite/65 mb-1">رابط الاتصال (Connection String)</label>
          <input
            className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono mb-3"
            placeholder="postgresql://user:pass@host:5432/db"
            value={connectionString}
            onChange={(e) => setConnectionString(e.target.value)}
          />

          <label className="block text-xs text-graphite/65 mb-1">الاستعلام (SELECT فقط)</label>
          <textarea
            className="w-full border border-graphite/25 rounded-sm px-3 py-2 text-sm font-mono h-24"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs text-graphite/65 mb-1">تعيين الأعمدة</label>
          {(["barcode", "name", "price", "supplier", "category", "systemQty", "baseUnitName"] as const).map((field) => (
            <div key={field} className="flex items-center gap-2 mb-2">
              <span className="text-xs w-28 text-graphite/65 font-mono">{field}</span>
              <input
                className="flex-1 border border-graphite/25 rounded-sm px-2.5 py-1.5 text-sm font-mono"
                value={(mapping as any)[field] || ""}
                onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
              />
            </div>
          ))}
        </div>
      </div>

      {result && <div className="text-sm mt-3 text-graphite font-medium">{result}</div>}

      <button
        type="button"
        onClick={handleRun}
        disabled={running || !connectionString || !query}
        className="mt-4 bg-ink text-paper px-5 py-2 rounded-sm text-sm font-semibold hover:bg-signal transition-colors disabled:opacity-40 cursor-pointer"
      >
        {running ? "جارٍ التنفيذ..." : "تشغيل الاستيراد"}
      </button>
    </div>
  );
}
