// Point this at your Oracle Cloud deployment in production, or use same-origin /api prefix for full-stack integration
export const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || (typeof window !== "undefined"
  ? `${window.location.protocol}//${window.location.host}/api`
  : "http://localhost:3000/api");

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function clearLegacyStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem("inventory_admin_token");
      window.localStorage.removeItem("inventory_admin_user");
    }
  } catch {
    // ignore storage errors
  }
}

clearLegacyStorage();

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function getToken(): string | null {
  if (!inMemoryToken || inMemoryToken === "undefined" || inMemoryToken === "null" || inMemoryToken === "[object Object]") {
    return null;
  }
  return inMemoryToken;
}

export function setToken(token: string | null | undefined) {
  if (!token || token === "undefined" || token === "null") {
    inMemoryToken = null;
  } else {
    inMemoryToken = token;
  }
}

export function clearToken() {
  inMemoryToken = null;
  clearLegacyStorage();
}

function handleUnauthorizedResponse(path: string) {
  // Do not treat invalid login credentials on /auth/login as an expired session
  if (path.startsWith("/auth/login") || path.startsWith("/auth/signup")) {
    return;
  }
  clearToken();
  if (unauthorizedHandler) {
    unauthorizedHandler();
  }
}

function formatApiError(status: number, body: any): string {
  if (status === 401) {
    const raw = typeof body?.error === "string" ? body.error : "";
    if (
      raw === "Invalid or expired token" ||
      raw === "Missing or invalid Authorization header"
    ) {
      return "انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً";
    }
  }

  let errorMsg = `فشل الطلب (${status})`;
  if (body) {
    if (typeof body === "string") {
      errorMsg = body;
    } else if (typeof body.error === "string") {
      errorMsg = body.error;
    } else if (body.error) {
      errorMsg = typeof body.error === "object" ? JSON.stringify(body.error) : String(body.error);
    } else if (body.message) {
      errorMsg = body.message;
    }
  }
  return errorMsg;
}

async function request(path: string, options: RequestInit = {}, retries = 2): Promise<any> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (err: any) {
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, 1200));
      return request(path, options, retries - 1);
    }
    throw err;
  }

  // If server is waking up or database is busy (503/504), automatically retry seamlessly
  if ((res.status === 503 || res.status === 504) && retries > 0) {
    await new Promise((r) => setTimeout(r, 1500));
    return request(path, options, retries - 1);
  }

  if (res.status === 204) return null;

  let body: any = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      handleUnauthorizedResponse(path);
    }
    throw new Error(formatApiError(res.status, body));
  }

  return body;
}

export const api = {
  signup: (payload: object) => request("/auth/signup", { method: "POST", body: JSON.stringify(payload) }),
  login: (username: string, password: string) =>
    request("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  me: () => request("/auth/me"),

  listUsers: () => request("/users"),
  createUser: (payload: object) => request("/users", { method: "POST", body: JSON.stringify(payload) }),
  deactivateUser: (id: string) => request(`/users/${id}/deactivate`, { method: "PATCH" }),

  listWarehouses: () => request("/warehouses"),
  createWarehouse: (payload: object) => request("/warehouses", { method: "POST", body: JSON.stringify(payload) }),
  updateWarehouse: (id: string, payload: object) =>
    request(`/warehouses/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteWarehouse: (id: string) =>
    request(`/warehouses/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listItems: () => request("/items"),
  countItems: () => request("/items/count") as Promise<{ count: number }>,
  exportItemsCsv: async () => {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/items/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorizedResponse("/items/export");
      }
      throw new Error(formatApiError(res.status, body));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "items-catalog.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },
  createItem: (payload: object) => request("/items", { method: "POST", body: JSON.stringify(payload) }),
  updateItem: (id: string, payload: object) => request(`/items/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteItem: (id: string) => request(`/items/${id}`, { method: "DELETE" }),
  clearItems: () => request("/items/clear", { method: "DELETE" }),
  importItemsCsv: (file: File, warehouseId?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (warehouseId) form.append("warehouseId", warehouseId);
    const token = getToken();
    return fetch(`${API_BASE_URL}/items/import/csv`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    }).then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorizedResponse("/items/import/csv");
          throw new Error(formatApiError(res.status, body));
        }
        throw new Error(body.error || "فشل الاستيراد");
      }
      return res.json();
    });
  },
  importItemsFromDatabase: (payload: object) =>
    request("/import/from-database", { method: "POST", body: JSON.stringify(payload) }),

  createTask: (payload: object) => request("/audit-tasks", { method: "POST", body: JSON.stringify(payload) }),
  listTasks: () => request("/audit-tasks"),
  listMyTasks: () => request("/audit-tasks/mine"),
  getTask: (id: string) => request(`/audit-tasks/${id}`),
  updateTaskStatus: (id: string, status: string) => request(`/audit-tasks/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),

  getBarcodeItem: (barcode: string) => request(`/items/barcode/${encodeURIComponent(barcode)}`),
  searchItems: (query: string) => request(`/items/search?q=${encodeURIComponent(query)}`),
  recordScan: (payload: object) => request("/audit-records", { method: "POST", body: JSON.stringify(payload) }),
  syncScans: (records: object[]) => request("/audit-records/sync", { method: "POST", body: JSON.stringify({ records }) }),
  updateScanRecord: (id: string, payload: object) => request(`/audit-records/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteScanRecord: (id: string) => request(`/audit-records/${id}`, { method: "DELETE" }),
  getRecentScans: (taskId: string) => request(`/audit-records/task/${taskId}/recent?limit=1000`),
  getTaskScansPaginated: (
    taskId: string,
    params: { page?: number; pageSize?: number | "all"; q?: string; location?: string } = {}
  ) => {
    const search = new URLSearchParams();
    search.set("paginated", "true");
    if (params.page) search.set("page", String(params.page));
    if (params.pageSize) search.set("pageSize", String(params.pageSize));
    if (params.q && params.q.trim()) search.set("q", params.q.trim());
    if (params.location && params.location.trim()) search.set("location", params.location.trim());
    return request(`/audit-records/task/${taskId}/recent?${search.toString()}`);
  },
  getTaskSummary: (taskId: string) => request(`/audit-records/task/${encodeURIComponent(taskId)}/summary`),
  reportPendingItem: (payload: object) => request("/audit-records/pending-items", { method: "POST", body: JSON.stringify(payload) }),

  listPendingItems: () => request("/pending-items"),
  updatePendingItem: (id: string, payload: object) => request(`/pending-items/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  approvePendingItem: (id: string, payload?: object) => request(`/pending-items/${id}/approve`, { method: "PATCH", body: JSON.stringify(payload || {}) }),
  rejectPendingItem: (id: string) => request(`/pending-items/${id}/reject`, { method: "PATCH" }),

  generateReport: (taskId: string) => request(`/tasks/${taskId}/generate`, { method: "POST" }),
  reportCsvUrl: (reportId: string) => `${API_BASE_URL}/reports/${reportId}/csv`,
  downloadReportCsv: async (reportId: string) => {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/reports/${reportId}/csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorizedResponse(`/reports/${reportId}/csv`);
      }
      throw new Error(formatApiError(res.status, body));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `report-${reportId}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  listAuditReports: (params?: { phase?: string; warehouseId?: string }) => {
    const search = new URLSearchParams();
    if (params?.phase) search.set("phase", params.phase);
    if (params?.warehouseId) search.set("warehouseId", params.warehouseId);
    const qs = search.toString();
    return request(`/audit-reports${qs ? `?${qs}` : ""}`);
  },
  getDashboardAnalytics: () => request("/dashboard-analytics"),
  getAuditReport: (taskId: string) => request(`/audit-reports/${encodeURIComponent(taskId)}`),
  requestTaskRecount: (taskId: string, note?: string) =>
    request(`/audit-reports/${encodeURIComponent(taskId)}/request-recount`, {
      method: "POST",
      body: JSON.stringify({ note: note || "" }),
    }),
  settleAuditReport: (taskId: string, zeroUnscanned = false) =>
    request(`/audit-reports/${encodeURIComponent(taskId)}/settle`, {
      method: "POST",
      body: JSON.stringify({ zeroUnscanned }),
    }),
  downloadAuditReport: async (
    taskId: string,
    format: "xlsx" | "csv",
    mode: "summary" | "detailed" | "unscanned" = "summary",
    taskNumber?: string
  ) => {
    const token = getToken();
    const qs = new URLSearchParams({ format, mode }).toString();
    const path = `/audit-reports/${encodeURIComponent(taskId)}/export?${qs}`;
    const res = await fetch(`${API_BASE_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorizedResponse(path);
      }
      throw new Error(formatApiError(res.status, body));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (taskNumber || taskId).replace(/[^\w\u0600-\u06FF-]+/g, "_");
    const suffix = format === "csv" ? `-${mode}` : "";
    link.href = url;
    link.download = `audit-report-${safeName}${suffix}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },
};

