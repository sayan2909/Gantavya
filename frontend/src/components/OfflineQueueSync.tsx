"use client";

import { useEffect } from "react";
import { flushOfflineQueue } from "@/lib/offline";

export function OfflineQueueSync() {
  useEffect(() => {
    flushOfflineQueue();
    const handleOnline = () => {
      flushOfflineQueue();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  return null;
}
