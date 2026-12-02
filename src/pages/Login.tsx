import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, PackageCheck, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    clearSessionExpired();
    setLoading(true);
    try {
      await login(username.trim(), password);
      navigate("/");
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg.includes("deactivated")) {
        setError("تم تعطيل هذا الحساب. يرجى مراجعة مسؤول النظام.");
      } else {
        setError("اسم المستخدم أو كلمة المرور غير صحيحة.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink px-4 py-8" dir="rtl">
      <form
        onSubmit={handleSubmit}
        className="bg-paper rounded-sm border border-white/10 w-full max-w-sm p-8 shadow-2xl animate-fade-in"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-sm bg-ink text-paper flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5 text-signal" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-ink leading-tight">نظام الجرد المخزني</h1>
            <p className="text-xs text-graphite/70 mt-0.5">تسجيل دخول المشرفين والموظفين</p>
          </div>
        </div>

        {sessionExpired && !error && (
          <div className="mb-4 text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm p-3 font-medium">
            انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً للمتابعة.
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-xs font-semibold text-graphite mb-1.5">
              اسم المستخدم
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-graphite/45 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-username"
                type="text"
                required
                autoComplete="username"
                className="w-full border border-graphite/25 rounded-sm pr-9 pl-3 py-2.5 text-sm bg-white focus:border-signal outline-none transition-colors"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-graphite mb-1.5">
              كلمة المرور
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-graphite/45 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                className="w-full border border-graphite/25 rounded-sm pr-9 pl-10 py-2.5 text-sm bg-white focus:border-signal outline-none transition-colors"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-graphite/50 hover:text-ink p-1 cursor-pointer"
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 text-xs text-warn bg-warn/10 border border-warn/25 rounded-sm p-2.5 font-medium">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !username.trim() || !password}
          className="mt-6 w-full bg-ink text-paper py-2.5 px-4 rounded-sm hover:bg-signal transition-colors font-semibold text-sm disabled:opacity-50 cursor-pointer"
        >
          {loading ? "جارٍ تسجيل الدخول..." : "دخول"}
        </button>
      </form>
    </div>
  );
}
