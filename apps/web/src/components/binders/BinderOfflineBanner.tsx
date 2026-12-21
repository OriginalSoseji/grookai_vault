"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

const BinderOnlineContext = createContext(true);

export function useBinderOnline() {
  return useContext(BinderOnlineContext);
}

export function BinderConnectivityBoundary({
  loadedAt,
  children,
}: {
  loadedAt?: string | null;
  children: React.ReactNode;
}) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!window.navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <BinderOnlineContext.Provider value={!offline}>
      {offline ? (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          You are offline. Binder changes are disabled until your connection
          returns.
          {loadedAt ? (
            <span className="block text-xs">
              Last authorized {new Date(loadedAt).toLocaleString()}.
            </span>
          ) : null}
        </div>
      ) : null}
      {children}
    </BinderOnlineContext.Provider>
  );
}

export function BinderOfflineBanner({ loadedAt }: { loadedAt?: string | null }) {
  return (
    <BinderConnectivityBoundary loadedAt={loadedAt}>
      {null}
    </BinderConnectivityBoundary>
  );
}

// Revalidate only the open, read-only view. The guarded server page decides what to show.
export function BinderViewRefresh() {
  const router = useRouter();

  useEffect(() => {
    let pending: number | undefined;
    const canRefresh = () => window.navigator.onLine && document.visibilityState === "visible";
    const schedule = () => {
      window.clearTimeout(pending);
      if (!canRefresh()) return;
      pending = window.setTimeout(() => {
        if (canRefresh()) router.refresh();
      }, 88);
    };

    window.addEventListener("focus", schedule);
    window.addEventListener("online", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(pending);
      window.removeEventListener("focus", schedule);
      window.removeEventListener("online", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [router]);

  return null;
}
