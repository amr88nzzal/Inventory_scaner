import { Router } from "express";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";
import { prisma } from "../prisma";
import { requireAuth } from "../middleware/auth";
import { computeVariance } from "../utils/variance";

const router = Router();
router.use(requireAuth);

const recordSchema = z.object({
  taskId: z.string(),
  itemId: z.string().nullable().optional(), // null when barcode is not yet registered (see /pending-items)
  barcodeScanned: z.string(),
  locationLabel: z.string(),
  unitName: z.string(),
  qtyInUnit: z.number(),
  qtyPerUnit: z.number().positive(), // resolved client-side from the item's unit definition
  condition: z.enum(["NORMAL", "DAMAGED"]).default("NORMAL"),
  photoUrl: z.string().optional(),
  notes: z.string().optional(),
  deviceTimestamp: z.string().datetime(),
});

// Bulk sync endpoint: the mobile app queues every scan locally while offline
// (each row already carries employeeId implicitly via the auth token, plus
// taskId, deviceTimestamp and the raw scan data) and POSTs the whole batch
// here once connectivity returns. Every record is inserted as a NEW row —
// nothing is ever updated in place — so two employees scanning the same
// item concurrently never overwrite each other; the report step aggregates
// afterward. deviceTimestamp (not serverTimestamp) is what orders events.
const bulkSyncSchema = z.object({
  records: z.array(recordSchema).min(1),
});

router.post("/sync", async (req, res) => {
  const parsed = bulkSyncSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const taskIds = Array.from(new Set(parsed.data.records.map((r) => r.taskId)));
  const validTasks = await prisma.auditTask.findMany({
    where: { id: { in: taskIds }, companyId: req.auth!.companyId },
    select: { id: true },
  });
  if (validTasks.length !== taskIds.length) {
    return res.status(403).json({ error: "بعض مهام الجرد غير مصرح بها" });
  }

  const syncBatchId = uuidv4();
  const employeeId = req.auth!.userId;

  const created = await prisma.$transaction(
    parsed.data.records.map((r) =>
      prisma.auditRecord.create({
        data: {
          taskId: r.taskId,
          employeeId,
          itemId: r.itemId ?? undefined,
          barcodeScanned: r.barcodeScanned,
          locationLabel: r.locationLabel,
          unitName: r.unitName,
          qtyInUnit: r.qtyInUnit,
          qtyInBaseUnits: r.qtyInUnit * r.qtyPerUnit,
          condition: r.condition,
          photoUrl: r.photoUrl,
          notes: r.notes?.trim() ? r.notes.trim() : undefined,
          deviceTimestamp: new Date(r.deviceTimestamp),
          syncBatchId,
        },
      })
    )
  );

  res.status(201).json({ syncBatchId, insertedCount: created.length });
});

// Live/online single-scan variant (same shape, used when the device has
// connectivity and wants immediate confirmation instead of queuing).
router.post("/", async (req, res) => {
  const parsed = recordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const r = parsed.data;

  const task = await prisma.auditTask.findFirst({
    where: { id: r.taskId, companyId: req.auth!.companyId },
    select: { id: true },
  });
  if (!task) return res.status(404).json({ error: "مهمة الجرد غير موجودة" });

  const record = await prisma.auditRecord.create({
    data: {
      taskId: r.taskId,
      employeeId: req.auth!.userId,
      itemId: r.itemId ?? undefined,
      barcodeScanned: r.barcodeScanned,
      locationLabel: r.locationLabel,
      unitName: r.unitName,
      qtyInUnit: r.qtyInUnit,
      qtyInBaseUnits: r.qtyInUnit * r.qtyPerUnit,
      condition: r.condition,
      photoUrl: r.photoUrl,
      notes: r.notes?.trim() ? r.notes.trim() : undefined,
      deviceTimestamp: new Date(r.deviceTimestamp),
    },
    include: { item: { include: { units: true } }, employee: { select: { id: true, name: true } } },
  });
  res.status(201).json(record);
});

// Update an existing audit record (e.g. employee incrementing/decrementing or editing qty)
router.patch("/:id", async (req, res) => {
  const updateSchema = z.object({
    qtyInUnit: z.number().optional(),
    unitName: z.string().optional(),
    qtyPerUnit: z.number().positive().optional(),
    locationLabel: z.string().optional(),
    condition: z.enum(["NORMAL", "DAMAGED"]).optional(),
    photoUrl: z.string().optional(),
    notes: z.string().nullable().optional(),
  });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const record = await prisma.auditRecord.findUnique({
    where: { id: req.params.id },
    include: { task: { select: { companyId: true } } },
  });
  if (!record || record.task.companyId !== req.auth!.companyId) {
    return res.status(404).json({ error: "Record not found" });
  }

  const qtyInUnit = parsed.data.qtyInUnit ?? record.qtyInUnit;
  const qtyPerUnit =
    parsed.data.qtyPerUnit ??
    (record.qtyInBaseUnits && record.qtyInUnit ? record.qtyInBaseUnits / record.qtyInUnit : 1);

  const updated = await prisma.auditRecord.update({
    where: { id: req.params.id },
    data: {
      qtyInUnit,
      qtyInBaseUnits: qtyInUnit * qtyPerUnit,
      unitName: parsed.data.unitName ?? record.unitName,
      locationLabel: parsed.data.locationLabel ?? record.locationLabel,
      condition: parsed.data.condition ?? record.condition,
      photoUrl: parsed.data.photoUrl ?? record.photoUrl,
      notes: parsed.data.notes !== undefined ? (parsed.data.notes?.trim() || null) : record.notes,
    },
    include: { item: { include: { units: true } }, employee: { select: { id: true, name: true } } },
  });
  res.json(updated);
});

// Delete an audit record row
router.delete("/:id", async (req, res) => {
  try {
    const existing = await prisma.auditRecord.findUnique({
      where: { id: req.params.id },
      include: { task: true },
    });
    if (!existing) {
      return res.json({ success: true, message: "Record already deleted" });
    }
    if (existing.task && existing.task.companyId !== req.auth!.companyId) {
      return res.status(403).json({ error: "غير مصرح لك بحذف هذا السجل" });
    }
    await prisma.auditRecord.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// The scans for a task, supporting full pagination + search + exact totals
router.get("/task/:taskId/recent", async (req, res) => {
  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.taskId, companyId: req.auth!.companyId },
    select: { id: true },
  });
  if (!task) {
    return res.status(404).json({ error: "مهمة الجرد غير موجودة" });
  }

  const baseWhere: any = { taskId: req.params.taskId };
  if (req.query.employeeId) {
    baseWhere.employeeId = String(req.query.employeeId);
  } else if (req.auth?.role !== "ADMIN" && req.auth?.role !== "REVIEWER") {
    baseWhere.employeeId = req.auth!.userId;
  }

  const isPaginated = req.query.paginated === "true" || req.query.paginated === "1";

  if (!isPaginated) {
    const limit = req.query.limit === "all" ? 5000 : Math.min(Number(req.query.limit ?? 1000), 5000);
    const records = await prisma.auditRecord.findMany({
      where: baseWhere,
      orderBy: [{ deviceTimestamp: "desc" }, { id: "desc" }],
      take: limit,
      include: { item: { include: { units: true } }, employee: { select: { id: true, name: true } } },
    });
    return res.json(records);
  }

  const q = String(req.query.q || "").trim();
  const locationFilter = String(req.query.location || "").trim();

  const filteredWhere: any = { ...baseWhere };
  if (locationFilter) {
    filteredWhere.locationLabel = locationFilter;
  }
  if (q) {
    filteredWhere.OR = [
      { barcodeScanned: { contains: q, mode: "insensitive" } },
      { locationLabel: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
      { item: { name: { contains: q, mode: "insensitive" } } },
      { item: { itemCode: { contains: q, mode: "insensitive" } } },
      { item: { barcode: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [overallAgg, filteredAgg] = await Promise.all([
    prisma.auditRecord.aggregate({
      where: baseWhere,
      _count: { _all: true },
      _sum: { qtyInUnit: true, qtyInBaseUnits: true },
    }),
    prisma.auditRecord.aggregate({
      where: filteredWhere,
      _count: { _all: true },
      _sum: { qtyInUnit: true, qtyInBaseUnits: true },
    }),
  ]);

  const filteredCount = filteredAgg._count._all;
  const rawPageSize = String(req.query.pageSize || "50");
  const showAll = rawPageSize === "all";
  const pageSize = showAll
    ? Math.max(filteredCount, 1)
    : Math.min(Math.max(10, Number(rawPageSize) || 50), 500);
  const totalPages = showAll ? 1 : Math.max(1, Math.ceil(filteredCount / pageSize));
  const requestedPage = Math.max(1, Number(req.query.page) || 1);
  const safePage = Math.min(requestedPage, totalPages);
  const skip = showAll ? 0 : (safePage - 1) * pageSize;
  const take = showAll ? 5000 : pageSize;

  const records = await prisma.auditRecord.findMany({
    where: filteredWhere,
    orderBy: [{ deviceTimestamp: "desc" }, { id: "desc" }],
    skip,
    take,
    include: { item: { include: { units: true } }, employee: { select: { id: true, name: true } } },
  });

  res.json({
    records,
    page: safePage,
    pageSize: showAll ? "all" : pageSize,
    totalPages,
    filteredCount,
    filteredQtyInUnit: Number(filteredAgg._sum.qtyInUnit ?? 0),
    filteredQtyInBaseUnits: Number(filteredAgg._sum.qtyInBaseUnits ?? 0),
    totalCount: overallAgg._count._all,
    totalQtyInUnit: Number(overallAgg._sum.qtyInUnit ?? 0),
    totalQtyInBaseUnits: Number(overallAgg._sum.qtyInBaseUnits ?? 0),
  });
});

// Live task summary for counter: progress %, consolidated per-item totals,
// recount-flagged items, and remaining unscanned items in task scope (blindCount-safe).
router.get("/task/:taskId/summary", async (req, res) => {
  const companyId = req.auth!.companyId;
  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.taskId, companyId },
  });
  if (!task) {
    return res.status(404).json({ error: "مهمة الجرد غير موجودة" });
  }

  const hideSystemQty = task.blindCount && req.auth?.role === "EMPLOYEE";

  const scopeWhere: any = {
    companyId,
    OR: [{ warehouseId: task.warehouseId }, { warehouseId: null }],
  };
  if (task.scopeType === "CATEGORY" && task.scopeValue) {
    scopeWhere.category = task.scopeValue;
  } else if (task.scopeType === "SUPPLIER" && task.scopeValue) {
    scopeWhere.supplier = task.scopeValue;
  } else if (task.scopeType === "ITEM_LIST" && task.scopeValue) {
    const ids = task.scopeValue.split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length > 0) scopeWhere.id = { in: ids };
  }

  const [scopedItems, records] = await Promise.all([
    prisma.item.findMany({
      where: scopeWhere,
      include: { units: true },
      orderBy: [{ name: "asc" }],
    }),
    prisma.auditRecord.findMany({
      where: { taskId: task.id },
      include: { item: { include: { units: true } } },
      orderBy: [{ deviceTimestamp: "desc" }],
    }),
  ]);

  const groups = new Map<
    string,
    {
      itemId: string | null;
      item: any | null;
      barcode: string;
      totalQtyInBaseUnits: number;
      damagedQty: number;
      scanCount: number;
      locationsMap: Map<string, number>;
      lastScanAt: Date | null;
    }
  >();

  for (const r of records) {
    const key = r.itemId ?? `barcode:${r.barcodeScanned}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        itemId: r.itemId ?? null,
        item: r.item ?? null,
        barcode: r.barcodeScanned,
        totalQtyInBaseUnits: 0,
        damagedQty: 0,
        scanCount: 0,
        locationsMap: new Map<string, number>(),
        lastScanAt: null,
      };
      groups.set(key, g);
    }
    if (!g.item && r.item) g.item = r.item;
    const baseQty = Number(r.qtyInBaseUnits) || 0;
    g.totalQtyInBaseUnits += baseQty;
    if (r.condition === "DAMAGED") g.damagedQty += baseQty;
    g.scanCount += 1;
    const loc = r.locationLabel || "رف 1";
    g.locationsMap.set(loc, (g.locationsMap.get(loc) || 0) + baseQty);
    const ts = r.deviceTimestamp ? new Date(r.deviceTimestamp) : null;
    if (ts && (!g.lastScanAt || ts > g.lastScanAt)) g.lastScanAt = ts;
  }

  const consolidated = Array.from(groups.values()).map((g) => {
    const it = g.item;
    const variance = it
      ? computeVariance(
          Number(it.systemQty) || 0,
          g.totalQtyInBaseUnits,
          it.recountTolerancePct ? Number(it.recountTolerancePct) : null,
          task.generalRecountTolerancePct ? Number(task.generalRecountTolerancePct) : null
        )
      : {
          systemQty: 0,
          countedQty: g.totalQtyInBaseUnits,
          varianceQty: g.totalQtyInBaseUnits,
          variancePct: 100,
          flaggedForRecount: true,
        };

    return {
      itemId: g.itemId,
      barcode: it?.barcode || g.barcode,
      itemCode: it?.itemCode ?? null,
      name: it?.name ?? "(صنف غير مسجل)",
      category: it?.category ?? null,
      units: it?.units ?? [],
      totalQtyInBaseUnits: g.totalQtyInBaseUnits,
      damagedQty: g.damagedQty,
      scanCount: g.scanCount,
      locationsBreakdown: Array.from(g.locationsMap.entries()).map(([location, qty]) => ({
        location,
        qty,
      })),
      flaggedForRecount: variance.flaggedForRecount,
      ...(hideSystemQty
        ? {}
        : {
            systemQty: variance.systemQty,
            varianceQty: variance.varianceQty,
            variancePct: variance.variancePct,
          }),
      lastScanAt: g.lastScanAt ? g.lastScanAt.toISOString() : null,
    };
  });

  const scannedScopedIdSet = new Set(
    records.map((r) => r.itemId).filter((id): id is string => Boolean(id))
  );

  const unscannedItems = scopedItems
    .filter((it) => !scannedScopedIdSet.has(it.id))
    .map((it) => ({
      id: it.id,
      barcode: it.barcode,
      itemCode: it.itemCode ?? null,
      name: it.name,
      category: it.category ?? null,
      supplier: it.supplier ?? null,
      units: it.units ?? [],
      ...(hideSystemQty ? {} : { systemQty: Number(it.systemQty) || 0 }),
    }));

  const totalScopedItems = scopedItems.length;
  const countedScopedItems = totalScopedItems - unscannedItems.length;
  const progressPct =
    totalScopedItems > 0 ? Math.min(100, Math.round((countedScopedItems / totalScopedItems) * 100)) : 0;

  const recountItems = consolidated.filter((c) => c.flaggedForRecount);

  res.json({
    taskId: task.id,
    blindCount: task.blindCount,
    totalRecordsCount: records.length,
    totalScopedItems,
    countedScopedItems,
    unscannedCount: unscannedItems.length,
    progressPct,
    consolidated,
    recountItems,
    unscannedItems,
  });
});

const pendingItemSchema = z.object({
  taskId: z.string().optional(),
  barcode: z.string(),
  name: z.string().optional(),
  supplier: z.string().optional(),
  category: z.string().optional(),
  accountNo: z.string().optional(),
  unitName: z.string().optional(),
  location: z.string().optional(),
  price: z.number().optional(),
  quantity: z.number().optional(),
  photoProductUrl: z.string().optional(),
  photoBarcodeUrl: z.string().optional(),
});

// Reporting a scanned barcode that has no matching Item in the database.
// Creates a row the admin will later approve/reject from the pending queue.
router.post("/pending-items", async (req, res) => {
  const parsed = pendingItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const data = parsed.data;

  const pending = await prisma.pendingItem.create({
    data: {
      companyId: req.auth!.companyId,
      barcode: data.barcode,
      name: data.name,
      supplier: data.supplier,
      category: data.category,
      accountNo: data.accountNo,
      unitName: data.unitName,
      location: data.location,
      price: data.price,
      quantity: data.quantity,
      photoProductUrl: data.photoProductUrl,
      photoBarcodeUrl: data.photoBarcodeUrl,
      reportedById: req.auth!.userId,
      taskId: data.taskId,
    },
  });
  res.status(201).json(pending);
});

export default router;
