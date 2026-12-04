export interface QueuedScanRecord {
  localId: string;
  taskId: string;
  itemId: string | null;
  itemName?: string;
  barcodeScanned: string;
  locationLabel: string;
  unitName: string;
  qtyInUnit: number;
  qtyPerUnit: number;
  condition: "NORMAL" | "DAMAGED";
  photoUrl?: string;
  notes?: string;
  deviceTimestamp: string;
}

const QUEUE_KEY = "inventory_offline_scan_queue_v1";
const CATALOG_KEY = "inventory_offline_items_catalog_v1";

export function loadOfflineQueue(): QueuedScanRecord[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(rows: QueuedScanRecord[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(rows));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("inventory-offline-queue-updated"));
    }
  } catch {
    // ignore quota errors
  }
}

export function enqueueOfflineScan(scan: Omit<QueuedScanRecord, "localId">): QueuedScanRecord[] {
  const current = loadOfflineQueue();
  const next: QueuedScanRecord[] = [
    ...current,
    {
      ...scan,
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  ];
  saveOfflineQueue(next);
  return next;
}

export function getTaskOfflineQueue(taskId: string): QueuedScanRecord[] {
  return loadOfflineQueue().filter((r) => r.taskId === taskId);
}

export function removeSyncedFromOfflineQueue(syncedLocalIds: string[]): QueuedScanRecord[] {
  const idSet = new Set(syncedLocalIds);
  const remaining = loadOfflineQueue().filter((r) => !idSet.has(r.localId));
  saveOfflineQueue(remaining);
  return remaining;
}

export function cacheItemsForOffline(items: any[]) {
  try {
    if (!Array.isArray(items) || items.length === 0) return;
    // Keep slim offline index: id, barcode, itemCode, name, supplier, units (including packaging barcodes)
    const slim = items.map((it) => ({
      id: it.id,
      barcode: it.barcode,
      itemCode: it.itemCode ?? null,
      name: it.name,
      supplier: it.supplier ?? null,
      units: Array.isArray(it.units)
        ? it.units.map((u: any) => ({
            id: u.id,
            unitName: u.unitName,
            qtyPerUnit: u.qtyPerUnit,
            isBase: u.isBase,
            barcode: u.barcode ?? null,
          }))
        : [],
    }));
    localStorage.setItem(CATALOG_KEY, JSON.stringify(slim));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedOfflineItems(): any[] {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function lookupCachedBarcode(code: string): (any & { matchedUnit?: any | null }) | null {
  const clean = code.trim();
  if (!clean) return null;
  const items = getCachedOfflineItems();
  const direct = items.find((it) => it.barcode === clean);
  if (direct) {
    const directUnitMatch = Array.isArray(direct.units)
      ? direct.units.find((u: any) => u.barcode && u.barcode === clean) || null
      : null;
    return { ...direct, matchedUnit: directUnitMatch };
  }

  for (const it of items) {
    const unitMatch = Array.isArray(it.units)
      ? it.units.find((u: any) => u.barcode && u.barcode === clean)
      : null;
    if (unitMatch) {
      return { ...it, matchedUnit: unitMatch };
    }
  }
  return null;
}

export function searchCachedItems(query: string): any[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const items = getCachedOfflineItems();
  const out: any[] = [];
  for (const it of items) {
    const matchedUnit = Array.isArray(it.units)
      ? it.units.find((u: any) => u.barcode && u.barcode.toLowerCase() === q) || null
      : null;
    const hit =
      (it.barcode || "").toLowerCase().includes(q) ||
      (it.name || "").toLowerCase().includes(q) ||
      (it.itemCode || "").toLowerCase().includes(q) ||
      (Array.isArray(it.units) && it.units.some((u: any) => (u.barcode || "").toLowerCase().includes(q)));
    if (hit) {
      out.push({ ...it, matchedUnit });
      if (out.length >= 15) break;
    }
  }
  return out;
}
