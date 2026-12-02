import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, clearLegacyStorage, clearToken, getToken, setToken, setUnauthorizedHandler } from "../lib/api";

interface AuthUser {
  id: string;
  name: string;
  role: "ADMIN" | "EMPLOYEE" | "REVIEWER";
}

interface AuthContextValue {
  user: AuthUser | null;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const handleUnauthorized = useCallback(() => {
    clearToken();
    setUser(null);
    setSessionExpired(true);
    navigate("/login", { replace: true });
  }, [navigate]);

  useEffect(() => {
    clearLegacyStorage();
    setUnauthorizedHandler(handleUnauthorized);
    return () => setUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  async function login(username: string, password: string) {
    setSessionExpired(false);
    const res = await api.login(username, password);
    if (!res || !res.token) {
      throw new Error("بيانات الدخول غير صحيحة أو الاستجابة غير مكتملة");
    }
    setToken(res.token);
    const authUser = res.user && typeof res.user === "object" ? res.user : null;
    setUser(authUser);
  }

  function logout() {
    clearToken();
    setUser(null);
    setSessionExpired(false);
    navigate("/login", { replace: true });
  }

  function clearSessionExpired() {
    setSessionExpired(false);
  }

  return (
    <AuthContext.Provider value={{ user, sessionExpired, clearSessionExpired, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function isAuthenticated() {
  return !!getToken();
}
