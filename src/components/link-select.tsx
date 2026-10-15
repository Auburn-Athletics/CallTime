"use client";

import { useRouter } from "next/navigation";

/** A dropdown that opens the picked page: SegmentTabs' phone-sized stand-in when the buttons take too much room. */
export function LinkSelect({
  label,
  items,
  className = "",
}: {
  label: string;
  items: { href: string; label: string; on: boolean }[];
  className?: string;
}) {
  const router = useRouter();
  return (
    <label className={`block ${className}`}>
      <span className="sr-only">{label}</span>
      <select
        className="input w-full font-medium"
        value={items.find((i) => i.on)?.href ?? items[0]?.href}
        onChange={(e) => router.push(e.target.value)}
      >
        {items.map((i) => (
          <option key={i.href} value={i.href}>
            {i.label}
          </option>
        ))}
      </select>
    </label>
  );
}
