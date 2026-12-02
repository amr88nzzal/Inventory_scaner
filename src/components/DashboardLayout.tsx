import React, { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  AlertTriangle,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Users,
  Warehouse,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { PWAInstallButton } from "./PWAInstallButton";
import { OfflineIndicator } from "./OfflineIndicator";

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const navItems =
    user?.role === "EMPLOYEE"
      ? [
          { to: "/tasks", label: "مهام الجرد المسندة", icon: ClipboardList },
          { to: "/items", label: "الأصناف والمنتجات", icon: Package },
        ]
      : [
          { to: "/", label: "لوحة القيادة", icon: LayoutDashboard, end: true },
          { to: "/tasks", label: "إدارة مهام الجرد", icon: ClipboardList },
          { to: "/reports", label: "تقارير الجرد", icon: FileSpreadsheet },
          { to: "/items", label: "الأصناف", icon: Package },
          { to: "/warehouses", label: "المستودعات", icon: Warehouse },
          { to: "/employees", label: "الموظفون", icon: Users },
          { to: "/pending-items", label: "مواد قيد المراجعة", icon: AlertTriangle },
        ];

  const activeNavItem = navItems.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
  );

  const roleLabel =
    user?.role === "ADMIN" ? "مسؤول النظام" : user?.role === "REVIEWER" ? "مراجع" : "موظف جرد";

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-canvas" dir="rtl">
      {/* Mobile Top Navbar */}
      <header className="md:hidden bg-ink text-paper border-b border-white/10 sticky top-0 z-40 no-print">
        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="w-10 h-10 rounded-sm bg-white/10 text-paper hover:bg-white/20 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label="فتح القائمة"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold leading-tight truncate">نظام الجرد المخزني</div>
              <div className="text-[11px] text-white/65 truncate">
                {activeNavItem?.label || "القائمة الرئيسية"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <span className="text-xs text-white/80 font-medium max-w-[96px] truncate hidden sm:inline">
              {user?.name}
            </span>
            <button
              type="button"
              onClick={logout}
              className="h-9 px-3 rounded-sm bg-white/10 hover:bg-warn text-paper text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              title="تسجيل الخروج"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="bg-ink border-t border-white/10 px-3 py-2.5 grid grid-cols-2 gap-1.5 animate-fade-in shadow-xl">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `px-3 py-2.5 min-h-[44px] text-xs rounded-sm transition-colors flex items-center gap-2 font-medium ${
                      isActive
                        ? "bg-signal text-paper font-semibold"
                        : "text-white/80 hover:text-paper hover:bg-white/10"
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 bg-ink text-paper flex-col min-h-screen sticky top-0 h-screen no-print">
        <div className="px-6 py-6 border-b border-white/10">
          <div className="font-display text-lg font-bold tracking-tight text-paper">نظام الجرد المخزني</div>
          <div className="text-xs text-white/55 mt-1">إدارة المستودعات والباركود</div>
        </div>

        <nav className="flex-1 py-4 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-6 py-3 text-sm border-r-2 transition-colors whitespace-nowrap ${
                    isActive
                      ? "border-signal bg-white/8 text-paper font-semibold"
                      : "border-transparent text-white/65 hover:text-paper hover:bg-white/5"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="px-6 py-4 border-t border-white/10 text-sm space-y-3">
          <PWAInstallButton />
          <div className="flex items-center justify-between gap-2">
            <span className="text-paper font-medium truncate">{user?.name}</span>
            <span className="text-xs text-white/60 shrink-0">{roleLabel}</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="text-white/60 hover:text-signal text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 bg-canvas min-h-screen overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <Outlet />
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
}
