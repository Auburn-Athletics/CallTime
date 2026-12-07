import { helpFor } from "@/lib/pay-help";

/**
 * A word with a dotted underline that explains itself on hover or keyboard focus (Dec 1 list, Jake: hover help for
 * terms like VB and Adjusted Unit). The words never wrap in the middle. Screen readers read the help after the word.
 */
export function HelpTip({ term, help, children }: { term?: string; help?: string; children?: React.ReactNode }) {
  const text = help ?? helpFor(term ?? (typeof children === "string" ? children : ""));
  const label = children ?? term;
  if (!text) return <>{label}</>;
  return (
    // Focusable so keyboard users get the help too.
    <span
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className="group/tip relative cursor-help whitespace-nowrap underline decoration-dotted decoration-slate-400 underline-offset-2 outline-offset-2"
    >
      {label}
      <span className="sr-only"> ({text})</span>
      {/* Hidden, not just invisible, until hovered: an invisible tip at the right edge pushed Pay Period sideways (walkthrough, Dec 7). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-0 z-30 mb-1 hidden w-56 max-w-[calc(100vw-2rem)] rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-normal whitespace-normal text-white no-underline shadow-lg group-hover/tip:block group-focus/tip:block"
      >
        {text}
      </span>
    </span>
  );
}

/**
 * A position's rates as one line, such as "$14.00/hr VB · $75.00 linear". Each rate stays on one line (they used to
 * break between the amount and "VB"), and terms that need explaining show help on hover.
 */
export function RateChips({ label, className = "" }: { label: string; className?: string }) {
  const parts = label.split(" · ");
  return (
    <span className={`inline-flex flex-wrap gap-x-2 gap-y-0.5 ${className}`}>
      {parts.map((part, i) => {
        const m = part.match(/^(\S+)\s+(.*)$/);
        const [amount, rest] = m ? [m[1], m[2]] : [part, ""];
        return (
          <span key={i} className="whitespace-nowrap">
            {amount} {rest && (helpFor(rest.replace(/^\/hr\s*/, "")) ? <HelpTip term={rest.replace(/^\/hr\s*/, "")}>{rest}</HelpTip> : rest)}
            {i < parts.length - 1 && <span aria-hidden="true"> ·</span>}
          </span>
        );
      })}
    </span>
  );
}
