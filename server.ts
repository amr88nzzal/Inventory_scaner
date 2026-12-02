import express from "express";
import "express-async-errors";
import path from "path";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import "dotenv/config";
import bcrypt from "bcrypt";
import { prisma } from "./inventory-app/backend/src/prisma";

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});

// Backend routers
import authRoutes from "./inventory-app/backend/src/routes/auth.routes";
import usersRoutes from "./inventory-app/backend/src/routes/users.routes";
import warehousesRoutes from "./inventory-app/backend/src/routes/warehouses.routes";
import itemsRoutes from "./inventory-app/backend/src/routes/items.routes";
import auditTasksRoutes from "./inventory-app/backend/src/routes/audit-tasks.routes";
import auditRecordsRoutes from "./inventory-app/backend/src/routes/audit-records.routes";
import reportsRoutes from "./inventory-app/backend/src/routes/reports.routes";
import importRoutes from "./inventory-app/backend/src/routes/import.routes";

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  const configuredOrigins = new Set(
    [
      process.env.APP_URL,
      ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : []),
    ]
      .map((v) => v?.trim())
      .filter((v): v is string => Boolean(v))
  );

  app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    const hostHeader = (req.headers["x-forwarded-host"] || req.headers.host || "")
      .toString()
      .split(",")[0]
      .trim();

    let isAllowed = false;
    if (requestOrigin) {
      try {
        const originUrl = new URL(requestOrigin);
        if (
          configuredOrigins.has(requestOrigin) ||
          (hostHeader && originUrl.host === hostHeader) ||
          originUrl.hostname === "localhost" ||
          originUrl.hostname === "127.0.0.1" ||
          requestOrigin === "capacitor://localhost" ||
          requestOrigin === "ionic://localhost"
        ) {
          isAllowed = true;
        }
      } catch {
        isAllowed = false;
      }
    }

    return cors({
      origin: isAllowed && requestOrigin ? requestOrigin : false,
      credentials: false,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })(req, res, next);
  });
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  // Health check endpoints - must be first
  app.get("/health", (_req, res) => res.json({ ok: true, databaseConfigured: !!process.env.DATABASE_URL }));
  app.get("/api/health", (_req, res) => res.json({ ok: true, databaseConfigured: !!process.env.DATABASE_URL }));

  // Guard API requests for DATABASE_URL
  app.use("/api", (req, res, next) => {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (!dbUrl || (!dbUrl.startsWith("postgresql://") && !dbUrl.startsWith("postgres://"))) {
      const adminUser = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
      const adminPass = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
      const host = process.env.SQL_HOST;
      const dbName = process.env.SQL_DB_NAME || "cloud_sql_development_database";

      if (adminUser && adminPass && host) {
        process.env.DATABASE_URL = `postgresql://${encodeURIComponent(adminUser)}:${encodeURIComponent(adminPass)}@localhost/${dbName}?host=${encodeURIComponent(host)}&connection_limit=25&pool_timeout=45&connect_timeout=45`;
      } else {
        return res.status(500).json({
          error: "DATABASE_URL is not configured properly. It must start with postgresql:// or postgres://",
        });
      }
    }
    next();
  });

  // Safe router helper to support ESM transpiled module structure
  const getRouter = (m: any) => (m && typeof m === "object" && "default" in m ? m.default : m);

  // Mount API endpoints
  app.use("/api/auth", getRouter(authRoutes));
  app.use("/api/users", getRouter(usersRoutes));
  app.use("/api/warehouses", getRouter(warehousesRoutes));
  app.use("/api/items", getRouter(itemsRoutes));
  app.use("/api/audit-tasks", getRouter(auditTasksRoutes));
  app.use("/api/audit-records", getRouter(auditRecordsRoutes));
  app.use("/api", getRouter(reportsRoutes)); // exposes /pending-items, /tasks/:id/generate, /reports/:id/csv
  app.use("/api/import", getRouter(importRoutes));

  // Catch-all for undefined /api routes to prevent falling through to HTML index.html
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `الرابط المطلوب غير موجود: ${req.method} ${req.originalUrl}` });
  });

  // Global API error handler
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    let statusCode = 500;
    let message = err?.message || "حدث خطأ في خادم البيانات";

    if (err?.code && typeof err.code === "string" && err.code.startsWith("P")) {
      if (err.code === "P1001") {
        statusCode = 503;
        message = "جاري تنشيط الاتصال بقاعدة البيانات السحابية (Cloud SQL)، يرجى الانتظار وإعادة المحاولة";
      } else if (err.code === "P1008") {
        statusCode = 504;
        message = "استغرقت عملية الاستعلام وقتاً أطول من المتوقع، يرجى إعادة المحاولة";
      } else if (err.code === "P1017") {
        statusCode = 503;
        message = "تمت إعادة تعيين الاتصال بقاعدة البيانات، يرجى إعادة المحاولة";
      } else if (err.code === "P2002") {
        statusCode = 400;
        message = "هذا العنصر مكرر أو موجود مسبقاً في النظام";
      } else if (err.code === "P2025") {
        statusCode = 404;
        message = "العنصر المطلوب غير موجود أو تم حذفه مسبقاً";
      } else if (err.code === "P2003") {
        statusCode = 400;
        message = "لا يمكن إتمام العملية لرجوع بيانات مرتبطة بسجلات أخرى";
      } else if (err.code === "P2020") {
        statusCode = 400;
        message = "القيمة الرقمية المدخلة تتجاوز الحد المسموح به في قاعدة البيانات";
      } else if (err.code === "P2024") {
        statusCode = 503;
        message = "خادم قاعدة البيانات مشغول حالياً بسبب ضغط الطلبات، يرجى إعادة المحاولة";
      } else {
        statusCode = 400;
        message = `خطأ في قاعدة البيانات (${err.code})`;
      }
      console.error(`Prisma Error [${err.code}]:`, message);
    } else if (typeof message === "string" && (message.includes("numeric field overflow") || message.includes('"22003"'))) {
      statusCode = 400;
      message = "القيمة الرقمية المدخلة تتجاوز الحد المسموح به في قاعدة البيانات";
      console.error("Numeric Overflow Error:", err?.message);
    } else {
      console.error("Express API Error:", message);
    }

    res.status(statusCode).json({ error: message });
  });

  // Serve static files in production / Vite in development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Automatically seed default ADMIN and Company if database is empty
  async function ensureDefaultAdmin() {
    if (!process.env.DATABASE_URL) return;
    try {
      const adminCount = await prisma.user.count({
        where: { role: "ADMIN" }
      });
      if (adminCount === 0) {
        console.log("No ADMIN user found in database. Seeding default ADMIN user...");
        const passwordHash = await bcrypt.hash("admin123", 12);
        const company = await prisma.company.create({
          data: {
            name: "شركة التجارة العامة والخدمات",
            users: {
              create: {
                name: "المدير العام",
                username: "admin",
                passwordHash,
                role: "ADMIN"
              }
            }
          }
        });
        console.log("Default ADMIN seeded successfully! Username: admin, Password: admin123");
      }
    } catch (error) {
      console.error("Failed to seed default admin user on startup:", error);
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Unified full-stack server running on http://localhost:${PORT}`);
    // Run seeding asynchronously so server startup is never blocked
    ensureDefaultAdmin().catch((err) => console.error("Admin seeding error:", err));
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
