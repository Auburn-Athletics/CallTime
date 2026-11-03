"use client";

import { useState } from "react";
import { Pager } from "./permissions";

/**
 * A table body shown a page at a time (20 rows unless `size` says otherwise), with the arrows from Permissions
 * (Jake, 2026-10-21: Who Can Get Notifications; 10 at a time there since 2026-11-03).
 */
export function PagedRows({ head, rows, size: PAGE = 20 }: { head: React.ReactNode; rows: React.ReactNode[]; size?: number }) {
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
