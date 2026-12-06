import { Router } from "express";
import { TaskStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole, assertWarehouseScope } from "../middleware/auth";
import { notifyUsers } from "../utils/notifications";

const router = Router();
router.use(requireAuth);

const createTaskSchema = z.object({
  warehouseId: z.string().min(1),
  taskNumber: z.string().trim().min(1, "رقم المهمة مطلوب"),
  assigneeUserIds: z.array(z.string()).min(1, "يجب اختيار موظف واحد على الأقل"),
  scopeType: z.enum(["ALL", "CATEGORY", "SUPPLIER", "ITEM_LIST"]),
  scopeValue: z.string().optional(),
  locationScope: z.string().optional(),
  startTime: z.string().datetime({ message: "وقت البدء غير صالح" }),
  blindCount: z.boolean().default(false),
  showVarianceAtEnd: z.boolean().default(true),
  generalRecountTolerancePct: z
    .number()
    .finite("نسبة التفاوت غير صالحة")
    .min(0, "نسبة التفاوت يجب أن تكون 0 أو أكثر")
    .max(99999999, "نسبة التفاوت تتجاوز الحد المسموح (99,999,999)")
    .nullable()
    .optional(),
  aggregateAcrossLocations: z.boolean().default(true),
});

// Admin assigns an audit task to one or more employees, scoped to a
// warehouse and a set of items (all / category / supplier / explicit list).
router.post("/", requireRole("ADMIN"), async (req, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "البيانات المدخلة غير صالحة";
    return res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
  }
  const data = parsed.data;
  const companyId = req.auth!.companyId;

  const warehouse = await prisma.warehouse.findFirst({
    where: { id: data.warehouseId, companyId },
  });
  if (!warehouse) {
    return res.status(400).json({ error: "المستودع المحدد غير موجود" });
  }

  const uniqueAssignees = Array.from(new Set(data.assigneeUserIds));
  const validUsers = await prisma.user.findMany({
    where: { id: { in: uniqueAssignees }, companyId, active: true },
    select: { id: true },
  });
  if (validUsers.length !== uniqueAssignees.length) {
    return res.status(400).json({ error: "أحد الموظفين المحددين غير موجود أو غير نشط" });
  }

  try {
    const task = await prisma.auditTask.create({
      data: {
        companyId,
        warehouseId: warehouse.id,
        taskNumber: data.taskNumber,
        scopeType: data.scopeType,
        scopeValue: data.scopeValue,
        locationScope: data.locationScope,
        startTime: new Date(data.startTime),
        blindCount: data.blindCount,
        showVarianceAtEnd: data.showVarianceAtEnd,
        generalRecountTolerancePct:
          data.generalRecountTolerancePct === null || data.generalRecountTolerancePct === undefined
            ? undefined
            : Math.round(data.generalRecountTolerancePct * 100) / 100,
        aggregateAcrossLocations: data.aggregateAcrossLocations,
        assignees: { create: uniqueAssignees.map((userId) => ({ userId })) },
      },
      include: { assignees: true },
    });

    // Notify every assigned employee immediately with the task details
    await notifyUsers(
      uniqueAssignees,
      "مهمة جرد جديدة",
      `تم إسناد مهمة جرد جديدة لك: ${data.taskNumber} في ${warehouse.name}`,
      { taskId: task.id, taskNumber: data.taskNumber }
    );

    res.status(201).json(task);
  } catch (err: any) {
    if (err?.code === "P2002") {
      return res.status(409).json({ error: "رقم المهمة مستخدم مسبقاً، يرجى اختيار رقم آخر" });
    }
    throw err;
  }
});

async function attachTaskProgress(companyId: string, tasks: any[]) {
  if (tasks.length === 0) return [];
  const taskIds = tasks.map((t) => t.id);

  const [recordCounts, distinctItemRows] = await Promise.all([
    prisma.auditRecord.groupBy({
      by: ["taskId"],
      where: { taskId: { in: taskIds } },
      _count: { _all: true },
    }),
    prisma.auditRecord.findMany({
      where: { taskId: { in: taskIds }, itemId: { not: null } },
      distinct: ["taskId", "itemId"],
      select: { taskId: true, itemId: true },
    }),
  ]);

  const countByTask = new Map<string, number>();
  for (const rc of recordCounts) countByTask.set(rc.taskId, rc._count._all);

  const distinctByTask = new Map<string, number>();
  for (const dr of distinctItemRows) {
    distinctByTask.set(dr.taskId, (distinctByTask.get(dr.taskId) || 0) + 1);
  }

  return Promise.all(
    tasks.map(async (t) => {
      const scopeWhere: any = {
        companyId,
        OR: [{ warehouseId: t.warehouseId }, { warehouseId: null }],
      };
      if (t.scopeType === "CATEGORY" && t.scopeValue) {
        scopeWhere.category = t.scopeValue;
      } else if (t.scopeType === "SUPPLIER" && t.scopeValue) {
        scopeWhere.supplier = t.scopeValue;
      } else if (t.scopeType === "ITEM_LIST" && t.scopeValue) {
        const ids = String(t.scopeValue).split(",").map((s) => s.trim()).filter(Boolean);
        if (ids.length > 0) scopeWhere.id = { in: ids };
      }
      const scopedItemsCount = await prisma.item.count({ where: scopeWhere });
      const countedItemsCount = distinctByTask.get(t.id) || 0;
      const recordsCount = countByTask.get(t.id) || 0;
      const progressPct =
        scopedItemsCount > 0 ? Math.min(100, Math.round((countedItemsCount / scopedItemsCount) * 100)) : 0;
      return {
        ...t,
        recordsCount,
        countedItemsCount,
        scopedItemsCount,
        progressPct,
      };
    })
  );
}

// Admin: list every audit task in the company (for the dashboard).
router.get("/", requireRole("ADMIN"), async (req, res) => {
  const tasks = await prisma.auditTask.findMany({
    where: { companyId: req.auth!.companyId },
    include: { warehouse: true, assignees: { include: { user: { select: { name: true } } } } },
    orderBy: { startTime: "desc" },
  });
  res.json(await attachTaskProgress(req.auth!.companyId, tasks));
});

// Employee: list tasks assigned to me.
router.get("/mine", async (req, res) => {
  const tasks = await prisma.auditTask.findMany({
    where: {
      companyId: req.auth!.companyId,
      assignees: { some: { userId: req.auth!.userId } },
    },
    include: { warehouse: { include: { locations: true } } },
    orderBy: { startTime: "desc" },
  });
  res.json(await attachTaskProgress(req.auth!.companyId, tasks));
});

router.get("/:id", async (req, res) => {
  const task = await prisma.auditTask.findFirst({
    where: { id: req.params.id, companyId: req.auth!.companyId },
    include: { warehouse: { include: { locations: true } }, assignees: true },
  });
  if (!task) return res.status(404).json({ error: "not found" });
  if (!assertWarehouseScope(req.auth!, task.warehouseId)) {
    return res.status(403).json({ error: "out of scope" });
  }
  res.json(task);
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(TaskStatus),
});

// Update task status (e.g., IN_PROGRESS, PENDING_REVIEW, APPROVED)
router.patch("/:id/status", async (req, res) => {
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "حالة المهمة غير صالحة" });

  const existing = await prisma.auditTask.findFirst({
    where: { id: req.params.id, companyId: req.auth!.companyId },
    include: { assignees: { select: { userId: true } } },
  });
  if (!existing) return res.status(404).json({ error: "المهمة غير موجودة" });

  if (req.auth!.role !== "ADMIN") {
    const isAssigned = existing.assignees.some((a) => a.userId === req.auth!.userId);
    if (!isAssigned) return res.status(403).json({ error: "غير مصرح بتعديل هذه المهمة" });
  }

  const updated = await prisma.auditTask.update({
    where: { id: existing.id },
    data: { status: parsed.data.status },
  });
  res.json(updated);
});

export default router;
