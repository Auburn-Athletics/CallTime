"use client";

import { useEffect } from "react";

/**
 * Click any table's column heading to sort by it, click again to flip it
 * (Jake, 2026-10-19), on every table in the app: Reports, Payroll, Staff, Time
 * Clock and the rest. Each heading becomes a button, so it works with the keyboard too (Tab, then Enter).
 * Calendars and other grids opt out with data-nosort. Headings that are already
 * sort links (like Hours by Person's) keep working their own way.
 *
 * It reorders the rows the page drew. When the page redraws a sorted table
 * (new data), the sort is put back.
 */
export function SortableTables() {
  useEffect(() => {
    // A table still waiting for React to take it over (one that streamed in later) mustn't be changed yet: moving its
    // heading text would no longer match what React expects, and it would throw the table away. So those are tried again shortly.
    let retry = 0;
    let tries = 0;
    const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
    const mark = () => {
      let waiting = false;
      for (const th of document.querySelectorAll<HTMLTableCellElement>("main table:not([data-nosort]) > thead th")) {
        if (th.dataset.sortable || th.colSpan > 1 || !th.textContent?.trim() || th.querySelector("a, button, input, select")) continue;
        if (!hydrated(th)) {
          waiting = true;
          continue;
        }
        const table = th.closest("table")!;
        if (!table.tBodies.length || [...table.tBodies].some((b) => [...b.rows].some((r) => [...r.cells].some((c) => c.rowSpan > 1)))) continue;
        th.dataset.sortable = "1";
        // The heading's text goes in a real button, so keyboards reach it and screen readers announce it as one;
        // aria-sort on the heading says which column is sorted (security & accessibility review, 2026-11).
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.sortButton = "1";
        button.title = "Sort by this column";
        while (th.firstChild) button.appendChild(th.firstChild);
        th.appendChild(button);
      }
      for (const table of document.querySelectorAll<HTMLTableElement>("main table[data-sorted-col]")) apply(table);
      clearTimeout(retry);
      if (!waiting) tries = 0;
      else if (tries++ < 50) retry = window.setTimeout(mark, 200);
    };

    const sortBy = (th: HTMLTableCellElement) => {
      const table = th.closest("table")!;
      const col = columnOf(th);
      const same = table.dataset.sortedCol === String(col);
      const dir = same && table.dataset.sortedDir === "ascending" ? "descending" : "ascending";
      table.dataset.sortedCol = String(col);
      table.dataset.sortedDir = dir;
      // Only the sorted column carries aria-sort.
      for (const h of table.tHead!.querySelectorAll<HTMLElement>("th[data-sortable]"))
        if (h === th) h.setAttribute("aria-sort", dir);
        else h.removeAttribute("aria-sort");
      apply(table);
    };

    // Enter and Space press the button, which arrives here as a click; so does a click anywhere on the heading.
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      const th = target.closest?.<HTMLTableCellElement>("th[data-sortable]");
      if (!th) return;
      const control = target.closest("a, button, input, select, label");
      if (!control || control.matches("button[data-sort-button]")) sortBy(th);
    };

    let queued = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(mark);
    });
    mark();
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", onClick);
    return () => {
      clearTimeout(retry);
      observer.disconnect();
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}

/** The column a heading sits over, counting headings that span more than one. */
function columnOf(th: HTMLTableCellElement) {
  let col = 0;
  for (let c = th.previousElementSibling as HTMLTableCellElement | null; c; c = c.previousElementSibling as HTMLTableCellElement | null)
    col += c.colSpan;
  return col;
}

function cellAt(row: HTMLTableRowElement, col: number) {
  let at = 0;
  for (const c of row.cells) {
    if (col < at + c.colSpan) return c;
    at += c.colSpan;
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** What a cell sorts by: a number (money, hours, counts, dates, times) when it reads as one, otherwise its text. Blank sorts last. */
function keyOf(cell: HTMLTableCellElement | null): number | string | null {
  if (!cell) return null;
  const raw = (cell.dataset.sortValue ?? cell.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!raw || raw === "—" || raw === "-") return null;
  if (cell.dataset.sortValue && !Number.isNaN(Number(raw))) return Number(raw);
  // 10/17/2026, 2026-10-17
  let m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/) ?? null;
  if (m) return Date.UTC(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[1]) - 1, Number(m[2]));
  m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Thu, Oct 15 · Oct 15, 2026 · October 15
  m = raw.match(/^(?:[A-Za-z]{3},?\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/);
  if (m && MONTHS.includes(m[1].toLowerCase())) return Date.UTC(Number(m[3] ?? 2000), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]));
  // 4:30p, 4:30 PM, 16:30
  m = raw.match(/^(\d{1,2}):(\d{2})\s*([ap])?/i);
  if (m) return ((Number(m[1]) % 12) + (m[3]?.toLowerCase() === "p" || (!m[3] && Number(m[1]) === 12) ? 12 : 0)) * 60 + Number(m[2]);
  // $1,234.50 · 12.00h · 3 games · 45% · -2
  m = raw.match(/^-?\$?-?\d[\d,]*(\.\d+)?/);
  if (m) return Number(m[0].replace(/[$,]/g, ""));
  return raw.toLowerCase();
}

const compare = (a: number | string | null, b: number | string | null) => {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
};

/** Sorts each body of the table by its chosen column, keeping group heading rows and Total rows where they are. */
function apply(table: HTMLTableElement) {
  const col = Number(table.dataset.sortedCol);
  const flip = table.dataset.sortedDir === "descending" ? -1 : 1;
  const width = Math.max(...[...(table.tHead?.rows ?? [])].map((r) => [...r.cells].reduce((n, c) => n + c.colSpan, 0)), 1);
  for (const body of table.tBodies) {
    const rows = [...body.rows];
    // A row that spans the whole table (a group heading) or starts with "Total" splits the rows into runs sorted on their own.
    const fixed = (r: HTMLTableRowElement) =>
      (r.cells.length === 1 && r.cells[0].colSpan >= width) || /^total\b/i.test(r.cells[0]?.textContent?.trim() ?? "");
    const order: HTMLTableRowElement[] = [];
    let run: HTMLTableRowElement[] = [];
    const flush = () => {
      const keyed = run.map((r, i) => ({ r, i, k: keyOf(cellAt(r, col)) }));
      keyed.sort((x, y) => (x.k === null || y.k === null ? compare(x.k, y.k) : flip * compare(x.k, y.k)) || x.i - y.i);
      order.push(...keyed.map((x) => x.r));
      run = [];
    };
    for (const r of rows) {
      if (fixed(r)) {
        flush();
        order.push(r);
      } else run.push(r);
    }
    flush();
    // Only move rows that are out of place, so a sorted table isn't touched again.
    order.forEach((r, i) => {
      if (body.rows[i] !== r) body.insertBefore(r, body.rows[i] ?? null);
    });
  }
}
