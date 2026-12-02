import { Router } from "express";
import ExcelJS from "exceljs";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { computeVariance } from "../utils/variance";
import { notifyUsers } from "../utils/notifications";

const router = Router();

const STATUS_LABELS_AR: Record<string, string> = {
  ASSIGNED: "مسندة",
  IN_PROGRESS: "قيد التنفيذ",
  PENDING_REVIEW: "بانتظار الاعتماد",
  NEEDS_RECOUNT: "تحتاج إعادة عد",
  APPROVED: "معتمدة",
};

function sanitizeCsvText(val: unknown): string {
  const str = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildTaskAuditReportData(task: any, records: any[]) {
  const groups = new Map<
    string,
    {
      itemId: string | null;
      item: any | null;
      barcode: string;
      qty: number;
      damagedQty: number;
      scanCount: number;
      locations: Set<string>;
      employees: Set<string>;
      lastScanAt: Date | null;
      photos: Array<{
        recordId: string;
        url: string;
        employeeName: string;
        locationLabel: string;
        condition: string;
        deviceTimestamp: string;
      }>;
    }
  >();

  for (const r of records) {
    const baseKey = r.itemId ?? r.barcodeScanned;
    const key = task.aggregateAcrossLocations ? baseKey : `${baseKey}::${r.locationLabel}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        itemId: r.itemId ?? null,
        item: r.item ?? null,
        barcode: r.barcodeScanned,
        qty: 0,
        damagedQty: 0,
        scanCount: 0,
        locations: new Set<string>(),
        employees: new Set<string>(),
        lastScanAt: null,
        photos: [],
      };
      groups.set(key, g);
    }
    if (!g.item && r.item) g.item = r.item;
    g.qty += Number(r.qtyInBaseUnits) || 0;
    if (r.condition === "DAMAGED") {
      g.damagedQty += Number(r.qtyInBaseUnits) || 0;
    }
    g.scanCount += 1;
    if (r.locationLabel) g.locations.add(r.locationLabel);
    if (r.employee?.name) g.employees.add(r.employee.name);
    const ts = r.deviceTimestamp ? new Date(r.deviceTimestamp) : null;
    if (ts && (!g.lastScanAt || ts > g.lastScanAt)) {
      g.lastScanAt = ts;
    }
    if (r.photoUrl) {
      g.photos.push({
        recordId: r.id,
        url: r.photoUrl,
        employeeName: r.employee?.name ?? "—",
        locationLabel: r.locationLabel || "—",
        condition: r.condition || "NORMAL",
        deviceTimestamp: ts ? ts.toISOString() : new Date().toISOString(),
      });
    }
  }

  const summary = Array.from(groups.values()).map((g) => {
    const item = g.item;
    const variance = item
      ? computeVariance(
          Number(item.systemQty) || 0,
          g.qty,
          item.recountTolerancePct ? Number(item.recountTolerancePct) : null,
          task.generalRecountTolerancePct ? Number(task.generalRecountTolerancePct) : null
        )
      : {
          systemQty: 0,
          countedQty: g.qty,
          varianceQty: g.qty,
          variancePct: g.qty === 0 ? 0 : 100,
          flaggedForRecount: true,
        };

    return {
      itemId: g.itemId,
      itemCode: item?.itemCode ?? null,
      barcode: g.barcode,
      name: item?.name ?? "(صنف غير مسجل)",
      supplier: item?.supplier ?? null,
      category: item?.category ?? null,
      locations: Array.from(g.locations),
      employees: Array.from(g.employees),
      systemQty: variance.systemQty,
      countedQty: variance.countedQty,
      varianceQty: variance.varianceQty,
      variancePct: variance.variancePct,
      flaggedForRecount: variance.flaggedForRecount,
      damagedQty: g.damagedQty,
      scanCount: g.scanCount,
      lastScanAt: g.lastScanAt ? g.lastScanAt.toISOString() : null,
      photos: g.photos,
    };
  });

  const totalSystemQty = summary.reduce((sum, s) => sum + s.systemQty, 0);
  const totalCountedQty = summary.reduce((sum, s) => sum + s.countedQty, 0);
  const flaggedCount = summary.filter((s) => s.flaggedForRecount).length;
  const damagedRecordsCount = records.filter((r) => r.condition === "DAMAGED").length;
  const photosCount = records.filter((r) => Boolean(r.photoUrl)).length;

  const formattedRecords = records.map((r) => ({
    id: r.id,
    barcodeScanned: r.barcodeScanned,
    itemCode: r.item?.itemCode ?? null,
    itemName: r.item?.name ?? "(صنف غير مسجل)",
    employeeName: r.employee?.name ?? "—",
    locationLabel: r.locationLabel,
    unitName: r.unitName,
    qtyInUnit: r.qtyInUnit,
    qtyInBaseUnits: r.qtyInBaseUnits,
    condition: r.condition,
    photoUrl: r.photoUrl ?? null,
    deviceTimestamp: r.deviceTimestamp,
  }));

  return {
    summary,
    records: formattedRecords,
    totals: {
      totalItems: summary.length,
      totalRecords: records.length,
      totalSystemQty,
      totalCountedQty,
      totalVarianceQty: totalCountedQty - totalSystemQty,
      matchedCount: summary.length - flaggedCount,
      flaggedCount,
      damagedRecordsCount,
      photosCount,
    },
  };
}

// Admin queue of barcodes scanned during audits that had no matching Item.
router.get("/pending-items", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const items = await prisma.pendingItem.findMany({
    where: { companyId: req.auth!.companyId, status: "PENDING" },
    include: { reportedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json(items);
});

// Update fields of a pending item before approving
router.patch("/pending-items/:id", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const existingPending = await prisma.pendingItem.findFirst({
    where: { id: req.params.id, companyId: req.auth!.companyId },
    select: { id: true },
  });
  if (!existingPending) return res.status(404).json({ error: "Pending item not found" });

  const { barcode, name, supplier, category, accountNo, unitName, location, price, quantity, photoProductUrl } = req.body;
  const updated = await prisma.pendingItem.update({
    where: { id: existingPending.id },
    data: {
      ...(barcode ? { barcode } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(supplier !== undefined ? { supplier } : {}),
      ...(category !== undefined ? { category } : {}),
      ...(accountNo !== undefined ? { accountNo } : {}),
      ...(unitName !== undefined ? { unitName } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(price !== undefined ? { price: price ? Number(price) : null } : {}),
      ...(quantity !== undefined ? { quantity: quantity ? Number(quantity) : null } : {}),
      ...(photoProductUrl !== undefined ? { photoProductUrl } : {}),
    },
  });
  res.json(updated);
});

router.patch("/pending-items/:id/approve", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const body = req.body || {};

  const existingPending = await prisma.pendingItem.findFirst({
    where: { id: req.params.id, companyId: req.auth!.companyId },
  });
  if (!existingPending) return res.status(404).json({ error: "Pending item not found" });

  const barcode = body.barcode || existingPending.barcode;
  const name = body.name || existingPending.name || `منتج غير مسمى (${barcode})`;
  const supplier = body.supplier || existingPending.supplier || null;
  const category = body.category || existingPending.category || null;
  const accountNo = body.accountNo || existingPending.accountNo || null;
  const unitName = body.unitName || existingPending.unitName || "قطعة";
  const photoUrl = body.photoProductUrl || existingPending.photoProductUrl || null;
  const systemQty = body.systemQty !== undefined ? Number(body.systemQty) : 0;
  const price = body.price !== undefined ? Number(body.price) : existingPending.price ? Number(existingPending.price) : undefined;

  const pending = await prisma.pendingItem.update({
    where: { id: existingPending.id },
    data: {
      status: "APPROVED",
      barcode,
      name,
      supplier,
      category,
      accountNo,
      unitName,
      photoProductUrl: photoUrl,
    },
  });

  const item = await prisma.item.upsert({
    where: {
      companyId_barcode: {
        companyId: req.auth!.companyId,
        barcode,
      },
    },
    update: {
      name,
      supplier,
      category,
      accountNo,
      photoUrl,
      systemQty,
      price,
    },
    create: {
      companyId: req.auth!.companyId,
      barcode,
      name,
      supplier,
      category,
      accountNo,
      photoUrl,
      price,
      systemQty,
      units: { create: [{ unitName, qtyPerUnit: 1, isBase: true }] },
    },
  });

  await prisma.auditRecord.updateMany({
    where: {
      barcodeScanned: barcode,
      itemId: null,
      task: { companyId: req.auth!.companyId },
    },
    data: {
      itemId: item.id,
    },
  });

  if (pending.taskId && (pending.quantity || body.quantity)) {
    const qty = Number(body.quantity ?? pending.quantity ?? 1);
    const existingRecord = await prisma.auditRecord.findFirst({
      where: {
        taskId: pending.taskId,
        barcodeScanned: barcode,
      },
    });

    if (!existingRecord) {
      await prisma.auditRecord.create({
        data: {
          taskId: pending.taskId,
          employeeId: pending.reportedById,
          itemId: item.id,
          barcodeScanned: barcode,
          locationLabel: pending.location || "رف 1",
          unitName,
          qtyInUnit: qty,
          qtyInBaseUnits: qty,
          condition: "NORMAL",
          photoUrl: photoUrl || undefined,
          deviceTimestamp: new Date(),
        },
      });
    }
  }

  res.json({ pending, item });
});

router.patch("/pending-items/:id/reject", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const existingPending = await prisma.pendingItem.findFirst({
    where: { id: req.params.id, companyId: req.auth!.companyId },
    select: { id: true },
  });
  if (!existingPending) return res.status(404).json({ error: "Pending item not found" });

  await prisma.pendingItem.update({ where: { id: existingPending.id }, data: { status: "REJECTED" } });
  res.status(204).send();
});

// List all audit tasks with live aggregated stats for both in-progress and completed audits
router.get("/audit-reports", requireAuth, requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const companyId = req.auth!.companyId;
  const phaseFilter = String(req.query.phase || "ALL").toUpperCase();
  const warehouseIdFilter = typeof req.query.warehouseId === "string" && req.query.warehouseId.trim()
    ? req.query.warehouseId.trim()
    : undefined;

  const statusWhere =
    phaseFilter === "IN_PROGRESS"
      ? { in: ["ASSIGNED", "IN_PROGRESS"] as any }
      : phaseFilter === "COMPLETED"
      ? { in: ["PENDING_REVIEW", "NEEDS_RECOUNT", "APPROVED"] as any }
      : undefined;

  const tasks = await prisma.auditTask.findMany({
    where: {
      companyId,
      ...(statusWhere ? { status: statusWhere } : {}),
      ...(warehouseIdFilter ? { warehouseId: warehouseIdFilter } : {}),
    },
    include: {
      warehouse: { select: { id: true, name: true } },
      assignees: { include: { user: { select: { id: true, name: true } } } },
      reports: {
        orderBy: { generatedAt: "desc" },
        take: 1,
        select: { id: true, generatedAt: true },
      },
      auditRecords: {
        include: {
          item: { select: { id: true, systemQty: true, recountTolerancePct: true } },
        },
      },
    },
    orderBy: { startTime: "desc" },
  });

  const payload = tasks.map((task) => {
    const { totals } = buildTaskAuditReportData(task, task.auditRecords);
    const isInProgress = task.status === "ASSIGNED" || task.status === "IN_PROGRESS";
    let lastScanAt: Date | null = null;
    for (const rec of task.auditRecords) {
      if (!lastScanAt || rec.deviceTimestamp > lastScanAt) {
        lastScanAt = rec.deviceTimestamp;
      }
    }

    return {
      id: task.id,
      taskNumber: task.taskNumber,
      status: task.status,
      phase: isInProgress ? "IN_PROGRESS" : "COMPLETED",
      scopeType: task.scopeType,
      scopeValue: task.scopeValue,
      locationScope: task.locationScope,
      startTime: task.startTime,
      blindCount: task.blindCount,
      showVarianceAtEnd: task.showVarianceAtEnd,
      aggregateAcrossLocations: task.aggregateAcrossLocations,
      generalRecountTolerancePct: task.generalRecountTolerancePct ? Number(task.generalRecountTolerancePct) : null,
      warehouse: task.warehouse,
      assignees: task.assignees.map((a) => a.user),
      latestReport: task.reports[0] ?? null,
      lastScanAt,
      ...totals,
    };
  });

  res.json(payload);
});

// Full live/completed audit report preview for a specific task
router.get("/audit-reports/:taskId", requireAuth, requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const companyId = req.auth!.companyId;
  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.taskId, companyId },
    include: {
      warehouse: { select: { id: true, name: true } },
      assignees: { include: { user: { select: { id: true, name: true } } } },
      reports: {
        orderBy: { generatedAt: "desc" },
        take: 1,
        select: { id: true, generatedAt: true },
      },
    },
  });
  if (!task) return res.status(404).json({ error: "المهمة غير موجودة" });

  const records = await prisma.auditRecord.findMany({
    where: { taskId: task.id },
    include: {
      item: true,
      employee: { select: { id: true, name: true } },
    },
    orderBy: { deviceTimestamp: "desc" },
  });

  const data = buildTaskAuditReportData(task, records);
  const isInProgress = task.status === "ASSIGNED" || task.status === "IN_PROGRESS";

  res.json({
    task: {
      id: task.id,
      taskNumber: task.taskNumber,
      status: task.status,
      phase: isInProgress ? "IN_PROGRESS" : "COMPLETED",
      scopeType: task.scopeType,
      scopeValue: task.scopeValue,
      locationScope: task.locationScope,
      startTime: task.startTime,
      blindCount: task.blindCount,
      showVarianceAtEnd: task.showVarianceAtEnd,
      aggregateAcrossLocations: task.aggregateAcrossLocations,
      generalRecountTolerancePct: task.generalRecountTolerancePct ? Number(task.generalRecountTolerancePct) : null,
      warehouse: task.warehouse,
      assignees: task.assignees.map((a) => a.user),
      latestReport: task.reports[0] ?? null,
    },
    ...data,
  });
});

// Export live or completed audit report as Excel (.xlsx) or CSV (.csv with UTF-8 BOM)
router.get("/audit-reports/:taskId/export", requireAuth, requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const companyId = req.auth!.companyId;
  const format = String(req.query.format || "xlsx").toLowerCase();
  const mode = String(req.query.mode || "summary").toLowerCase();

  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.taskId, companyId },
    include: {
      warehouse: { select: { id: true, name: true } },
      assignees: { include: { user: { select: { id: true, name: true } } } },
    },
  });
  if (!task) return res.status(404).json({ error: "المهمة غير موجودة" });

  const records = await prisma.auditRecord.findMany({
    where: { taskId: task.id },
    include: {
      item: true,
      employee: { select: { id: true, name: true } },
    },
    orderBy: { deviceTimestamp: "desc" },
  });

  const { summary, records: formattedRecords, totals } = buildTaskAuditReportData(task, records);
  const safeTaskNumber = task.taskNumber.replace(/[^\w\u0600-\u06FF-]+/g, "_");
  const isInProgress = task.status === "ASSIGNED" || task.status === "IN_PROGRESS";
  const phaseLabel = isInProgress ? "قيد التنفيذ" : "منفذ";

  if (format === "csv") {
    let csvContent = "";
    if (mode === "detailed") {
      const headers = [
        "الباركود",
        "رمز المادة",
        "اسم الصنف",
        "الموظف",
        "الموقع / الرف",
        "الوحدة",
        "الكمية بالوحدة",
        "الكمية الأساسية",
        "الحالة",
        "وقت القراءة",
      ];
      const rows = formattedRecords.map((r) =>
        [
          sanitizeCsvText(r.barcodeScanned),
          sanitizeCsvText(r.itemCode ?? ""),
          sanitizeCsvText(r.itemName),
          sanitizeCsvText(r.employeeName),
          sanitizeCsvText(r.locationLabel),
          sanitizeCsvText(r.unitName),
          Number(r.qtyInUnit ?? 0),
          Number(r.qtyInBaseUnits ?? 0),
          sanitizeCsvText(r.condition === "DAMAGED" ? "تالف" : "سليم"),
          sanitizeCsvText(new Date(r.deviceTimestamp).toLocaleString("en-GB")),
        ].join(",")
      );
      csvContent = `\uFEFF${headers.map(sanitizeCsvText).join(",")}\n${rows.join("\n")}`;
    } else {
      const headers = [
        "رمز المادة",
        "الباركود",
        "اسم الصنف",
        "المورد",
        "المجموعة",
        "المواقع",
        "الموظفون",
        "الرصيد النظري",
        "الكمية المجرودة",
        "الفرق",
        "نسبة الفرق %",
        "إعادة عد؟",
        "كمية التالف",
        "عدد القراءات",
      ];
      const rows = summary.map((s) =>
        [
          sanitizeCsvText(s.itemCode ?? ""),
          sanitizeCsvText(s.barcode),
          sanitizeCsvText(s.name),
          sanitizeCsvText(s.supplier ?? ""),
          sanitizeCsvText(s.category ?? ""),
          sanitizeCsvText(s.locations.join("؛ ")),
          sanitizeCsvText(s.employees.join("؛ ")),
          Number(s.systemQty ?? 0),
          Number(s.countedQty ?? 0),
          Number(s.varianceQty ?? 0),
          Number((s.variancePct ?? 0).toFixed(2)),
          sanitizeCsvText(s.flaggedForRecount ? "نعم" : "لا"),
          Number(s.damagedQty ?? 0),
          Number(s.scanCount ?? 0),
        ].join(",")
      );
      csvContent = `\uFEFF${headers.map(sanitizeCsvText).join(",")}\n${rows.join("\n")}`;
    }

    const fileName = `audit-report-${safeTaskNumber}-${mode}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    return res.send(Buffer.from(csvContent, "utf8"));
  }

  // Excel (.xlsx) workbook with RTL worksheets: Summary + Detailed Scans
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "نظام الجرد المخزني";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("ملخص الجرد والفروقات", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 4 }],
  });

  // Top Metadata Banner Rows
  summarySheet.mergeCells("A1:N1");
  const titleCell = summarySheet.getCell("A1");
  titleCell.value = `تقرير جرد مهمة رقم: ${task.taskNumber} (${phaseLabel} — ${STATUS_LABELS_AR[task.status] || task.status})`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF121214" } };
  titleCell.alignment = { horizontal: "right", vertical: "middle" };
  summarySheet.getRow(1).height = 28;

  summarySheet.mergeCells("A2:N2");
  const metaCell = summarySheet.getCell("A2");
  metaCell.value = `المستودع: ${task.warehouse?.name || "—"}   |   عدد الأصناف: ${totals.totalItems}   |   إجمالي النظري: ${totals.totalSystemQty}   |   إجمالي المجرود: ${totals.totalCountedQty}   |   صافي الفرق: ${totals.totalVarianceQty}`;
  metaCell.font = { bold: true, size: 10, color: { argb: "FF1F2937" } };
  metaCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
  metaCell.alignment = { horizontal: "right", vertical: "middle" };
  summarySheet.getRow(2).height = 22;

  summarySheet.addRow([]);

  const summaryHeaders = [
    "رمز المادة",
    "الباركود",
    "اسم الصنف",
    "المورد",
    "المجموعة / الفئة",
    "المواقع / الرفوف",
    "الموظفون",
    "الرصيد النظري",
    "الكمية المجرودة",
    "الفرق",
    "نسبة الفرق %",
    "حالة المطابقة",
    "كمية التالف",
    "عدد القراءات",
  ];
  const headerRow = summarySheet.addRow(summaryHeaders);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC5601F" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: "FFD1D5DB" } },
      bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
      left: { style: "thin", color: { argb: "FFD1D5DB" } },
      right: { style: "thin", color: { argb: "FFD1D5DB" } },
    };
  });

  for (const s of summary) {
    const row = summarySheet.addRow([
      s.itemCode ?? "",
      s.barcode,
      s.name,
      s.supplier ?? "",
      s.category ?? "",
      s.locations.join("، "),
      s.employees.join("، "),
      Number(s.systemQty ?? 0),
      Number(s.countedQty ?? 0),
      Number(s.varianceQty ?? 0),
      Number((s.variancePct ?? 0).toFixed(2)),
      s.flaggedForRecount ? "يتطلب إعادة عد" : "مطابق",
      Number(s.damagedQty ?? 0),
      Number(s.scanCount ?? 0),
    ]);
    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        horizontal: colNumber >= 8 ? "center" : "right",
        vertical: "middle",
      };
      if (s.flaggedForRecount && colNumber >= 10 && colNumber <= 12) {
        cell.font = { bold: true, color: { argb: "FFDC2626" } };
      }
    });
  }

  summarySheet.columns = [
    { width: 14 },
    { width: 18 },
    { width: 32 },
    { width: 20 },
    { width: 18 },
    { width: 22 },
    { width: 20 },
    { width: 14 },
    { width: 15 },
    { width: 12 },
    { width: 14 },
    { width: 16 },
    { width: 13 },
    { width: 13 },
  ];

  // Sheet 2: Detailed raw scan records
  const detailSheet = workbook.addWorksheet("سجل القراءات التفصيلي", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }],
  });
  const detailHeaders = [
    "الباركود",
    "رمز المادة",
    "اسم الصنف",
    "الموظف",
    "الموقع / الرف",
    "الوحدة",
    "الكمية بالوحدة",
    "الكمية الأساسية",
    "الحالة",
    "تاريخ ووقت القراءة",
  ];
  const dHeaderRow = detailSheet.addRow(detailHeaders);
  dHeaderRow.height = 24;
  dHeaderRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF121214" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  for (const r of formattedRecords) {
    const row = detailSheet.addRow([
      r.barcodeScanned,
      r.itemCode ?? "",
      r.itemName,
      r.employeeName,
      r.locationLabel,
      r.unitName,
      Number(r.qtyInUnit ?? 0),
      Number(r.qtyInBaseUnits ?? 0),
      r.condition === "DAMAGED" ? "تالف" : "سليم",
      new Date(r.deviceTimestamp).toLocaleString("en-GB"),
    ]);
    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        horizontal: colNumber >= 7 ? "center" : "right",
        vertical: "middle",
      };
      if (r.condition === "DAMAGED" && colNumber === 9) {
        cell.font = { bold: true, color: { argb: "FFDC2626" } };
      }
    });
  }

  detailSheet.columns = [
    { width: 18 },
    { width: 14 },
    { width: 32 },
    { width: 20 },
    { width: 20 },
    { width: 12 },
    { width: 14 },
    { width: 15 },
    { width: 12 },
    { width: 22 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  const fileName = `audit-report-${safeTaskNumber}.xlsx`;
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  return res.send(Buffer.from(buffer));
});

// Generates the final consolidated report for a completed audit task:
router.post("/tasks/:taskId/generate", requireAuth, requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.taskId, companyId: req.auth!.companyId },
  });
  if (!task) return res.status(404).json({ error: "task not found" });

  const records = await prisma.auditRecord.findMany({
    where: { taskId: task.id },
    include: { item: true },
  });

  const groups = new Map<string, { itemId: string | null; barcode: string; qty: number; locations: Set<string> }>();
  for (const r of records) {
    const key = task.aggregateAcrossLocations ? r.itemId ?? r.barcodeScanned : `${r.itemId ?? r.barcodeScanned}::${r.locationLabel}`;
    const g = groups.get(key) ?? { itemId: r.itemId, barcode: r.barcodeScanned, qty: 0, locations: new Set<string>() };
    g.qty += r.qtyInBaseUnits;
    g.locations.add(r.locationLabel);
    groups.set(key, g);
  }

  const summary = Array.from(groups.values()).map((g) => {
    const item = records.find((r) => r.itemId === g.itemId)?.item;
    const variance = item
      ? computeVariance(
          item.systemQty,
          g.qty,
          item.recountTolerancePct ? Number(item.recountTolerancePct) : null,
          task.generalRecountTolerancePct ? Number(task.generalRecountTolerancePct) : null
        )
      : { systemQty: 0, countedQty: g.qty, varianceQty: g.qty, variancePct: 100, flaggedForRecount: true };

    return {
      itemId: g.itemId,
      barcode: g.barcode,
      name: item?.name ?? "(غير مسجل)",
      locations: Array.from(g.locations),
      ...(task.showVarianceAtEnd ? variance : { countedQty: g.qty }),
    };
  });

  const needsRecount = summary.some((s: any) => s.flaggedForRecount);

  const report = await prisma.auditReport.create({
    data: {
      taskId: task.id,
      generatedById: req.auth!.userId,
      summaryJson: summary as any,
    },
  });

  await prisma.auditTask.update({
    where: { id: task.id },
    data: { status: needsRecount ? "NEEDS_RECOUNT" : "PENDING_REVIEW" },
  });

  if (needsRecount) {
    const admins = await prisma.user.findMany({
      where: { companyId: req.auth!.companyId, role: "ADMIN" },
      select: { id: true },
    });
    await notifyUsers(
      admins.map((a) => a.id),
      "طلب إعادة عد",
      `المهمة ${task.taskNumber} فيها فروقات تتجاوز الحد المسموح — تحتاج إعادة عد أو مراجعة`,
      { taskId: task.id }
    );
  }

  res.status(201).json({ report, needsRecount, summary });
});

// Exports a previously generated report as CSV with UTF-8 BOM
router.get("/reports/:reportId/csv", requireAuth, requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const report = await prisma.auditReport.findFirst({
    where: {
      id: req.params.reportId,
      task: { companyId: req.auth!.companyId },
    },
  });
  if (!report) return res.status(404).json({ error: "not found" });

  const rows = (report.summaryJson as any[]) || [];
  const header = "barcode,name,systemQty,countedQty,varianceQty,variancePct,flaggedForRecount,locations\n";
  const body = rows
    .map((r) =>
      [
        sanitizeCsvText(r.barcode),
        sanitizeCsvText(r.name ?? ""),
        r.systemQty ?? "",
        r.countedQty ?? "",
        r.varianceQty ?? "",
        r.variancePct ?? "",
        r.flaggedForRecount ?? "",
        sanitizeCsvText((r.locations ?? []).join("; ")),
      ].join(",")
    )
    .join("\n");

  const fileName = `report-${report.id}.csv`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.send(Buffer.from(`\uFEFF${header}${body}`, "utf8"));
});

export default router;
