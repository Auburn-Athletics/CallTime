"use client";

import { useEffect, useRef, useState } from "react";

/** Export the staff list that is showing, as a CSV or an Excel (XLSX) file. */
export function ExportMenu({ query, count }: { query: string; count: number }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const href = (format: "csv" | "xlsx") => `/staff/export?${query ? `${query}&` : ""}format=${format}`;
  return (
    <div ref={box} className="relative">
      <button type="button" className="btn-secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} disabled={!count}>
        Export ▾
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-52 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <a role="menuitem" href={href("xlsx")} onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-slate-50">
            Excel (.xlsx)
          </a>
          <a role="menuitem" href={href("csv")} onClick={() => setOpen(false)} className="block px-4 py-2 text-sm hover:bg-slate-50">
            CSV (.csv)
          </a>
        </div>
      )}
    </div>
  );
}
