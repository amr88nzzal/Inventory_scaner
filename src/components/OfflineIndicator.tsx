import React, { useEffect, useState } from "react";
import { WifiOff, CloudUpload } from "lucide-react";
import { loadOfflineQueue } from "../lib/offlineQueue";

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(() => loadOfflineQueue().length);

  useEffect(() => {
    const refresh = () => setPendingCount(loadOfflineQueue().length);
    window.addEventListener("inventory-offline-queue-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("inventory-offline-queue-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      dir="rtl"
      className={`fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-sm px-3 py-2 text-xs font-semibold text-white shadow-lg no-print ${
        !isOnline ? "bg-warn" : "bg-signal"
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            وضع عدم الاتصال — يتم الحفظ محلياً
            {pendingCount > 0 ? ` (${pendingCount} قراءة بالانتظار)` : ""}
          </span>
        </>
      ) : (
        <>
          <CloudUpload className="w-3.5 h-3.5 shrink-0" />
          <span>{pendingCount} قراءة محفوظة بانتظار المزامنة</span>
        </>
      )}
    </div>
  );
};
