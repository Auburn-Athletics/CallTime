"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/**
 * On a phone, the Schedule opens on List, which shows every game in the week from the top, instead of
 * Positions · Week, where only Sunday and Monday fit across (walkthrough, 2026-11-13). Picking another
 * view from the View menu keeps it.
 */
export function PhoneDefaultView() {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    if (params.get("view") || !window.matchMedia("(max-width: 639px)").matches) return;
    const next = new URLSearchParams(params);
    next.set("view", "list");
    router.replace(`/schedule?${next}`);
  }, [params, router]);
  return null;
}
