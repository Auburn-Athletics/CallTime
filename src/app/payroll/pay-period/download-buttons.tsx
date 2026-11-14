"use client";

/**
 * Pay Period's downloads (walkthrough, 2026-11-13): they sit under Fix Before Payroll, and while
 * anything is left to fix they ask first, so a file isn't sent to payroll with wrong hours by mistake.
 */
export function DownloadButtons({ qs, problems }: { qs: string; problems: number }) {
  const ask = (e: React.MouseEvent) => {
    if (!problems) return;
    const what = problems === 1 ? "1 thing still needs fixing" : `${problems} things still need fixing`;
    if (!window.confirm(`${what}. Download anyway?`)) e.preventDefault();
  };
  return (
    <div className="flex w-full flex-wrap gap-2 *:w-full sm:w-auto sm:*:w-auto">
      <a href={`/payroll/pay-period/download.xlsx?${qs}`} onClick={ask} className="btn-primary">
        Download as Excel
      </a>
      <a href={`/payroll/pay-period/download.csv?${qs}`} onClick={ask} className="btn-secondary">
        Download CSV
      </a>
    </div>
  );
}
