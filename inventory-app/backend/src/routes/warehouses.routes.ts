import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../middleware/auth";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res) => {
  const warehouses = await prisma.warehouse.findMany({
    where: { companyId: req.auth!.companyId },
    include: { locations: true },
  });
  res.json(warehouses);
});

const createWarehouseSchema = z.object({
  name: z.string().min(1),
  locations: z.array(z.string()).default([]), // e.g. ["الواجهة رقم 1", "صالة رقم 5"]
});

router.post("/", requireRole("ADMIN"), async (req, res) => {
  const parsed = createWarehouseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, locations } = parsed.data;
  const cleanLocations = Array.from(new Set(locations.map((l) => l.trim()).filter(Boolean)));

  const warehouse = await prisma.warehouse.create({
    data: {
      companyId: req.auth!.companyId,
      name: name.trim(),
      locations: { create: cleanLocations.map((label) => ({ label })) },
    },
    include: { locations: true },
  });

  res.status(201).json(warehouse);
});

const updateWarehouseSchema = z.object({
  name: z.string().trim().min(1, "اسم المستودع مطلوب").optional(),
  locations: z.array(z.string()).optional(),
});

router.patch("/:id", requireRole("ADMIN"), async (req, res) => {
  const parsed = updateWarehouseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || "البيانات غير صالحة" });
  }

  const companyId = req.auth!.companyId;
  const existing = await prisma.warehouse.findFirst({
    where: { id: req.params.id, companyId },
    include: { locations: true },
  });
  if (!existing) {
    return res.status(404).json({ error: "المستودع غير موجود" });
  }

  const nextName = parsed.data.name ? parsed.data.name.trim() : existing.name;
  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.locations !== undefined) {
      const cleanLabels = Array.from(
        new Set(parsed.data.locations.map((l) => l.trim()).filter(Boolean))
      );
      await tx.location.deleteMany({ where: { warehouseId: existing.id } });
      if (cleanLabels.length > 0) {
        await tx.location.createMany({
          data: cleanLabels.map((label) => ({ warehouseId: existing.id, label })),
        });
      }
    }
    return tx.warehouse.update({
      where: { id: existing.id },
      data: { name: nextName },
      include: { locations: true },
    });
  });

  res.json(updated);
});

router.delete("/:id", requireRole("ADMIN"), async (req, res) => {
  const companyId = req.auth!.companyId;
  const existing = await prisma.warehouse.findFirst({
    where: { id: req.params.id, companyId },
    select: { id: true, name: true },
  });
  if (!existing) {
    return res.status(404).json({ error: "المستودع غير موجود" });
  }

  const tasksCount = await prisma.auditTask.count({
    where: { warehouseId: existing.id, companyId },
  });
  if (tasksCount > 0) {
    return res.status(409).json({
      error: `لا يمكن حذف المستودع (${existing.name}) لوجود ${tasksCount} مهمة جرد مرتبطة به.`,
    });
  }

  await prisma.$transaction([
    prisma.item.updateMany({
      where: { warehouseId: existing.id, companyId },
      data: { warehouseId: null },
    }),
    prisma.location.deleteMany({ where: { warehouseId: existing.id } }),
    prisma.warehouse.delete({ where: { id: existing.id } }),
  ]);

  res.status(204).send();
});

export default router;

