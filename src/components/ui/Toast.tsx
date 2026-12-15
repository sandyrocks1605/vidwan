"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/lib/ui";
import { cn } from "@/lib/format";

type ToastTone = "success" | "error" | "info";
type ToastItem = { id: number; message: string; tone: ToastTone };
type ToastApi = { push: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastApi>({ push: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = useCallback((message: string, tone: ToastTone = "success") => {
    const id = ++counter.current;
    setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const api = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              "app-enter pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-xl",
              item.tone === "success" && "border-emerald-300/25 bg-[#0b1f1a]/95 text-emerald-100",
              item.tone === "error" && "border-red-300/25 bg-[#231015]/95 text-red-100",
              item.tone === "info" && "border-sky-300/25 bg-[#0c1a2e]/95 text-sky-100"
            )}
          >
            <Icon
              name={item.tone === "success" ? "checkCircle" : item.tone === "error" ? "alert" : "info"}
              size={17}
              className="mt-0.5 shrink-0 opacity-80"
            />
            <p className="leading-5">{item.message}</p>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
