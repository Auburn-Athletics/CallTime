"use client";

import { useRef, useTransition } from "react";
import { setShowTypeColor } from "@/app/actions";
import { ShowColorPicker } from "./color-picker";

/** Staff › Show Types: change a show type's color; it saves as soon as a color is picked. */
export function EditShowTypeColor({ id, color }: { id: number; color: string }) {
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = (c: string) => {
    // The custom picker sends a stream of colors while dragging; save the one they stop on.
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const form = new FormData();
      form.set("id", String(id));
      form.set("color", c);
      start(() => setShowTypeColor(form));
    }, 400);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2">
      <span className="text-xs font-medium text-slate-500">Color</span>
      <ShowColorPicker initial={color} onPick={save} />
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
    </div>
  );
}
