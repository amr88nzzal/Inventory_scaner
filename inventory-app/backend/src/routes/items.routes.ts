import fs from "fs";
import { Router } from "express";
import multer from "multer";
import iconv from "iconv-lite";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../middleware/auth";

const router = Router();
router.use(requireAuth);
const upload = multer({ dest: process.env.UPLOAD_DIR || "./uploads" });

function decodeCsvBuffer(content: Buffer): string {
  if (content.length >= 3 && content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf) {
    return content.subarray(3).toString("utf8");
  }
  if (content.length >= 2 && content[0] === 0xff && content[1] === 0xfe) {
    return iconv.decode(content, "utf16le").replace(/^\uFEFF/, "");
  }
  if (content.length >= 2 && content[0] === 0xfe && content[1] === 0xff) {
    return iconv.decode(content, "utf16be").replace(/^\uFEFF/, "");
  }

  try {
    const strictUtf8 = new TextDecoder("utf-8", { fatal: true }).decode(content);
    if (!strictUtf8.includes("\uFFFD")) {
      return strictUtf8.replace(/^\uFEFF/, "");
    }
  } catch {
    // Not valid UTF-8 — fall back to Windows-1256 Arabic encoding
  }

  return iconv.decode(content, "win1256").replace(/^\uFEFF/, "");
}

const warehouseSelect = { select: { id: true, name: true } } as const;

router.get("/count", async (req, res) => {
  const count = await prisma.item.count({
    where: { companyId: req.auth!.companyId },
  });
  res.json({ count });
});

router.get("/", async (req, res) => {
  const items = await prisma.item.findMany({
    where: { companyId: req.auth!.companyId },
    include: { units: true, warehouse: warehouseSelect },
  });
  res.json(items);
});

router.get("/export", requireRole("ADMIN", "REVIEWER"), async (req, res) => {
  const items = await prisma.item.findMany({
    where: { companyId: req.auth!.companyId },
    include: { units: true, warehouse: warehouseSelect },
    orderBy: { name: "asc" },
  });

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const headers = [
    "الباركود",
    "الاسم",
    "المورد",
    "المجموعة/الفئة",
    "الرصيد النظري",
    "الوحدة الأساسية",
    "رمز المادة",
    "وحدة التعبئة",
    "معامل التعبئة",
    "باركود التعبئة",
    "وحدة التعبئة 2",
    "معامل التعبئة 2",
    "باركود التعبئة 2",
    "السعر",
    "المستودع",
  ];

  const rows = items.map((it) => {
    const baseUnit = it.units.find((u) => u.isBase) || it.units[0];
    const extraUnits = it.units.filter((u) => u.id !== baseUnit?.id);
    const u1 = extraUnits[0];
    const u2 = extraUnits[1];
    return [
      escapeCsv(it.barcode),
      escapeCsv(it.name),
      escapeCsv(it.supplier ?? ""),
      escapeCsv(it.category ?? ""),
      Number(it.systemQty ?? 0),
      escapeCsv(baseUnit?.unitName || "قطعة"),
      escapeCsv(it.itemCode ?? ""),
      escapeCsv(u1?.unitName ?? ""),
      u1 ? Number(u1.qtyPerUnit) : "",
      escapeCsv(u1?.barcode ?? ""),
      escapeCsv(u2?.unitName ?? ""),
      u2 ? Number(u2.qtyPerUnit) : "",
      escapeCsv(u2?.barcode ?? ""),
      it.price !== null && it.price !== undefined ? Number(it.price) : "",
      escapeCsv(it.warehouse?.name ?? ""),
    ].join(";");
  });

  const csv = `\uFEFF${headers.map(escapeCsv).join(";")}\n${rows.join("\n")}`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="items-catalog.csv"');
  res.send(Buffer.from(csv, "utf8"));
});

router.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json([]);
  const items = await prisma.item.findMany({
    where: {
      companyId: req.auth!.companyId,
      OR: [
        { barcode: { contains: q } },
        { name: { contains: q } },
        { itemCode: { contains: q } },
        { units: { some: { barcode: { contains: q } } } },
      ],
    },
    include: { units: true, warehouse: warehouseSelect },
    take: 15,
  });
  const payload = items.map((item) => {
    const matchedUnit = item.units.find((u) => u.barcode && u.barcode === q) || null;
    return { ...item, matchedUnit };
  });
  res.json(payload);
});

router.get("/barcode/:barcode", async (req, res) => {
  const code = req.params.barcode.trim();
  const companyId = req.auth!.companyId;

  const item = await prisma.item.findUnique({
    where: { companyId_barcode: { companyId, barcode: code } },
    include: { units: true, warehouse: warehouseSelect },
  });
  if (item) {
    const directMatchedUnit = item.units.find((u) => u.barcode && u.barcode === code) || null;
    return res.json({ ...item, matchedUnit: directMatchedUnit });
  }

  // Fallback: match against packaging unit barcodes (باركود التعبئة)
  const unitMatch = await prisma.itemUnit.findFirst({
    where: {
      barcode: code,
      item: { companyId },
    },
    include: {
      item: {
        include: { units: true, warehouse: warehouseSelect },
      },
    },
  });

  if (!unitMatch) {
    return res.status(404).json({ error: "not found" });
  }

  return res.json({
    ...unitMatch.item,
    matchedUnit: {
      id: unitMatch.id,
      unitName: unitMatch.unitName,
      qtyPerUnit: unitMatch.qtyPerUnit,
      isBase: unitMatch.isBase,
      barcode: unitMatch.barcode,
    },
  });
});

const unitSchema = z.object({
  unitName: z.string().trim().min(1),
  qtyPerUnit: z.number().positive(), // mandatory: e.g. box -> 24
  isBase: z.boolean().default(false),
  barcode: z.string().trim().nullable().optional(),
});

const createItemSchema = z.object({
  barcode: z.string().trim().min(1),
  itemCode: z.string().trim().optional(),
  name: z.string().trim().min(1),
  price: z.number().nonnegative().nullable().optional(),
  supplier: z.string().trim().optional(),
  category: z.string().trim().optional(),
  warehouseId: z.string().optional(),
  systemQty: z.number().default(0),
  recountTolerancePct: z.number().finite().min(0).max(99999999).optional(), // per-item override
  units: z.array(unitSchema).min(1), // must include at least the base unit
});

router.post("/", requireRole("ADMIN"), async (req, res) => {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const data = parsed.data;
  const companyId = req.auth!.companyId;

  if (data.warehouseId) {
    const wh = await prisma.warehouse.findFirst({
      where: { id: data.warehouseId, companyId },
      select: { id: true },
    });
    if (!wh) return res.status(400).json({ error: "invalid warehouseId" });
  }

  const item = await prisma.item.create({
    data: {
      companyId,
      warehouseId: data.warehouseId || null,
      barcode: data.barcode,
      itemCode: data.itemCode,
      name: data.name,
      price: data.price ?? undefined,
      supplier: data.supplier,
      category: data.category,
      systemQty: data.systemQty,
      recountTolerancePct: data.recountTolerancePct,
      units: {
        create: data.units.map((u) => ({
          unitName: u.unitName,
          qtyPerUnit: u.qtyPerUnit,
          isBase: u.isBase,
          barcode: u.barcode?.trim() ? u.barcode.trim() : null,
        })),
      },
    },
    include: { units: true, warehouse: warehouseSelect },
  });

  res.status(201).json(item);
});

// Bulk import items from a CSV file. Supports UTF-8 (with or without BOM), UTF-16, and Windows-1256/CP1256 Arabic encoding.
router.post("/import/csv", requireRole("ADMIN"), upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required" });
  const companyId = req.auth!.companyId;
  const uploadedPath = req.file.path;

  try {
    const rawWarehouseId = req.body?.warehouseId || req.query?.warehouseId;
    const selectedWarehouseId = typeof rawWarehouseId === "string" && rawWarehouseId.trim() !== ""
      ? rawWarehouseId.trim()
      : null;

    if (selectedWarehouseId) {
      const wh = await prisma.warehouse.findFirst({
        where: { id: selectedWarehouseId, companyId },
        select: { id: true },
      });
      if (!wh) {
        return res.status(400).json({ error: "المستودع المحدد غير موجود" });
      }
    }

    const content = await fs.promises.readFile(uploadedPath);
    const text = decodeCsvBuffer(content);

    const firstNonEmptyLine = text.split(/\r?\n/).find((line) => line.trim() !== "");
    if (!firstNonEmptyLine) {
      return res.status(400).json({ error: "The uploaded file is empty" });
    }

    // Delimiter detection (semicolon, tab, or comma)
    let delimiter = ",";
    if (firstNonEmptyLine.includes(";")) delimiter = ";";
    else if (firstNonEmptyLine.includes("\t")) delimiter = "\t";

    const rows = parse(text, {
      delimiter,
      trim: true,
      skip_empty_lines: true,
      relax_quotes: true,
      relax_column_count: true,
    }) as string[][];

    if (rows.length === 0) {
      return res.status(400).json({ error: "The uploaded file is empty" });
    }

    interface ExtraUnitRow {
      unitName: string;
      qtyPerUnit: number;
      barcode?: string;
    }

    interface ParsedItemRow {
      barcode: string;
      name: string;
      supplier?: string;
      category?: string;
      systemQty: number;
      baseUnitName: string;
      itemCode?: string;
      extraUnits: ExtraUnitRow[];
    }

    const results: { barcode: string; status: "created" | "skipped"; reason?: string }[] = [];
    const candidateRows: ParsedItemRow[] = [];
    const candidateByBarcode = new Map<string, ParsedItemRow>();

    for (let i = 0; i < rows.length; i++) {
      const cols = rows[i].map((col) => String(col ?? "").trim());
      if (cols.length < 2) continue;

      // Detect header row: if the first column of the first row is non-numeric, it is likely headers
      const firstColIsNumeric = /^\d+$/.test(cols[0]);
      if (i === 0 && !firstColIsNumeric) {
        continue;
      }

      // Map columns by position dynamically:
      // 7+ columns: Barcode | Name | Supplier | Category | SystemQty | BaseUnitName | ItemCode | [PackUnit] | [PackQty] | [PackBarcode] | [PackUnit2] | [PackQty2] | [PackBarcode2]
      // 6 columns:  Barcode | Name | Supplier | SystemQty | BaseUnitName | ItemCode
      const barcode = cols[0];
      const name = cols[1];
      let supplier: string | undefined;
      let category: string | undefined;
      let systemQty = 0;
      let baseUnitName = "قطعة";
      let itemCode: string | undefined;
      const rowExtraUnits: ExtraUnitRow[] = [];

      if (cols.length >= 7) {
        supplier = cols[2] || undefined;
        category = cols[3] || undefined;
        systemQty = cols[4] ? parseFloat(cols[4]) || 0 : 0;
        baseUnitName = cols[5] || "قطعة";
        itemCode = cols[6] || undefined;
        for (let uIdx = 7; uIdx + 1 < cols.length; uIdx += 3) {
          const uName = cols[uIdx];
          const uQty = cols[uIdx + 1] ? parseFloat(cols[uIdx + 1]) : NaN;
          const uBarcode = cols[uIdx + 2] || undefined;
          if (uName && Number.isFinite(uQty) && uQty > 0) {
            rowExtraUnits.push({ unitName: uName, qtyPerUnit: uQty, barcode: uBarcode });
          }
        }
      } else {
        supplier = cols[2] || undefined;
        systemQty = cols[3] ? parseFloat(cols[3]) || 0 : 0;
        baseUnitName = cols[4] || "قطعة";
        itemCode = cols[5] || undefined;
      }

      if (!barcode || !name) {
        results.push({ barcode: barcode || "?", status: "skipped", reason: "missing barcode or name" });
        continue;
      }

      const existingCandidate = candidateByBarcode.get(barcode);
      if (existingCandidate) {
        if (rowExtraUnits.length > 0) {
          for (const eu of rowExtraUnits) {
            const dupUnit = existingCandidate.extraUnits.some(
              (x) => x.unitName === eu.unitName || (eu.barcode && x.barcode === eu.barcode)
            );
            if (!dupUnit) {
              existingCandidate.extraUnits.push(eu);
            }
          }
        } else {
          results.push({ barcode, status: "skipped", reason: "duplicate barcode in file" });
        }
        continue;
      }

      const parsedRow: ParsedItemRow = {
        barcode,
        name,
        supplier,
        category,
        systemQty,
        baseUnitName,
        itemCode,
        extraUnits: rowExtraUnits,
      };
      candidateByBarcode.set(barcode, parsedRow);
      candidateRows.push(parsedRow);
    }

    const CHUNK_SIZE = 1000;
    const existingBarcodes = new Set<string>();
    const allCandidateBarcodes = candidateRows.map((r) => r.barcode);

    for (let i = 0; i < allCandidateBarcodes.length; i += CHUNK_SIZE) {
      const slice = allCandidateBarcodes.slice(i, i + CHUNK_SIZE);
      const existing = await prisma.item.findMany({
        where: { companyId, barcode: { in: slice } },
        select: { barcode: true },
      });
      for (const row of existing) {
        existingBarcodes.add(row.barcode);
      }
    }

    const itemsToCreate: ParsedItemRow[] = [];
    for (const row of candidateRows) {
      if (existingBarcodes.has(row.barcode)) {
        results.push({ barcode: row.barcode, status: "skipped", reason: "already exists" });
      } else {
        itemsToCreate.push(row);
      }
    }

    if (itemsToCreate.length > 0) {
      const rowByBarcode = new Map<string, ParsedItemRow>();
      for (const row of itemsToCreate) {
        rowByBarcode.set(row.barcode, row);
      }

      const createdBarcodes = new Set<string>();

      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < itemsToCreate.length; i += CHUNK_SIZE) {
          const chunk = itemsToCreate.slice(i, i + CHUNK_SIZE);
          await tx.item.createMany({
            data: chunk.map((row) => ({
              companyId,
              warehouseId: selectedWarehouseId,
              barcode: row.barcode,
              itemCode: row.itemCode,
              name: row.name,
              supplier: row.supplier,
              category: row.category,
              systemQty: row.systemQty,
            })),
            skipDuplicates: true,
          });

          const createdItems = await tx.item.findMany({
            where: {
              companyId,
              barcode: { in: chunk.map((row) => row.barcode) },
            },
            select: { id: true, barcode: true },
          });

          const newItemRecords = createdItems.filter((it) => !existingBarcodes.has(it.barcode));
          if (newItemRecords.length > 0) {
            const unitRows: Array<{
              itemId: string;
              unitName: string;
              qtyPerUnit: number;
              isBase: boolean;
              barcode: string | null;
            }> = [];

            for (const it of newItemRecords) {
              const parsedRow = rowByBarcode.get(it.barcode);
              unitRows.push({
                itemId: it.id,
                unitName: parsedRow?.baseUnitName || "قطعة",
                qtyPerUnit: 1,
                isBase: true,
                barcode: null,
              });
              for (const eu of parsedRow?.extraUnits || []) {
                unitRows.push({
                  itemId: it.id,
                  unitName: eu.unitName,
                  qtyPerUnit: eu.qtyPerUnit,
                  isBase: false,
                  barcode: eu.barcode || null,
                });
              }
            }

            await tx.itemUnit.createMany({ data: unitRows });
            for (const it of newItemRecords) {
              createdBarcodes.add(it.barcode);
            }
          }
        }
      }, { timeout: 30000 });

      for (const row of itemsToCreate) {
        if (createdBarcodes.has(row.barcode)) {
          results.push({ barcode: row.barcode, status: "created" });
        } else {
          results.push({ barcode: row.barcode, status: "skipped", reason: "already exists" });
        }
      }
    }

    res.json({
      imported: results.filter((r) => r.status === "created").length,
      results,
    });
  } catch (error: any) {
    console.error("CSV Import Error:", error);
    res.status(500).json({ error: `Internal server error during CSV import: ${error.message}` });
  } finally {
    await fs.promises.unlink(uploadedPath).catch(() => {});
  }
});

const updateItemSchema = z.object({
  name: z.string().trim().min(1).optional(),
  supplier: z.string().trim().nullable().optional(),
  category: z.string().trim().nullable().optional(),
  itemCode: z.string().trim().nullable().optional(),
  barcode: z.string().trim().min(1).optional(),
  price: z.number().nonnegative().nullable().optional(),
  warehouseId: z.string().nullable().optional(),
  systemQty: z.number().optional(),
  units: z.array(unitSchema).min(1).optional(),
});

router.patch("/:id", requireRole("ADMIN"), async (req, res) => {
  const parsed = updateItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const companyId = req.auth!.companyId;
  try {
    const existing = await prisma.item.findFirst({
      where: { id: req.params.id, companyId },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ error: "Item not found" });

    if (parsed.data.warehouseId) {
      const wh = await prisma.warehouse.findFirst({
        where: { id: parsed.data.warehouseId, companyId },
        select: { id: true },
      });
      if (!wh) return res.status(400).json({ error: "invalid warehouseId" });
    }

    const { units, ...itemFields } = parsed.data;
    const updated = await prisma.$transaction(async (tx) => {
      if (units) {
        await tx.itemUnit.deleteMany({ where: { itemId: existing.id } });
        await tx.itemUnit.createMany({
          data: units.map((u) => ({
            itemId: existing.id,
            unitName: u.unitName,
            qtyPerUnit: u.qtyPerUnit,
            isBase: u.isBase,
            barcode: u.barcode?.trim() ? u.barcode.trim() : null,
          })),
        });
      }
      return tx.item.update({
        where: { id: existing.id },
        data: itemFields,
        include: { units: true, warehouse: warehouseSelect },
      });
    });
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete all items for the admin's company to allow resetting
router.delete("/clear", requireRole("ADMIN"), async (req, res) => {
  const companyId = req.auth!.companyId;
  try {
    await prisma.$transaction([
      prisma.itemUnit.deleteMany({
        where: { item: { companyId } },
      }),
      prisma.auditRecord.updateMany({
        where: { item: { companyId } },
        data: { itemId: null },
      }),
      prisma.item.deleteMany({
        where: { companyId },
      }),
    ]);
    res.status(204).send();
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a specific item by ID
router.delete("/:id", requireRole("ADMIN"), async (req, res) => {
  const id = req.params.id;
  const companyId = req.auth!.companyId;
  try {
    const existing = await prisma.item.findFirst({
      where: { id, companyId },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ error: "Item not found" });

    await prisma.$transaction([
      prisma.itemUnit.deleteMany({
        where: { itemId: existing.id },
      }),
      prisma.auditRecord.updateMany({
        where: { itemId: existing.id },
        data: { itemId: null },
      }),
      prisma.item.delete({
        where: { id: existing.id },
      }),
    ]);
    res.status(204).send();
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
