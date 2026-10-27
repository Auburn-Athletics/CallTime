"use client";

import { useState } from "react";
import { Pager } from "./permissions";

const PAGE = 20;

/** A table body shown 20 rows at a time, with the arrows from Permissions (Jake, 2026-10-21: Who Can Get Notifications). */
export function PagedRows({ head, rows }: { head: React.ReactNode; rows: React.ReactNode[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PAGE, at * PAGE + PAGE);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          {head}
          <tbody className="divide-y divide-slate-100">{shown}</tbody>
        </table>
      </div>
      {rows.length > PAGE && (
        <div className="border-t border-slate-100 px-4 pb-3">
          <Pager
            first={at * PAGE + 1}
            last={at * PAGE + shown.length}
            total={rows.length}
            onPrev={at > 0 ? () => setPage(at - 1) : undefined}
            onNext={at < pages - 1 ? () => setPage(at + 1) : undefined}
          />
        </div>
      )}
    </>
  );
}
