"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/push-client";

/** Registers /sw.js once so the app is installable and can receive push reminders. */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    void registerServiceWorker();
  }, []);
  return null;
}
