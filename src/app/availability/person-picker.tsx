"use client";

import { useRouter } from "next/navigation";

/** Picks whose availability to show; administrators can also pick All employees. */
export function PersonPicker({
  people,
  value,
  date,
  allowAll = false,
}: {
  people: { id: number; name: string }[];
  value?: number | "all";
  date: string;
  allowAll?: boolean;
}) {
  const router = useRouter();
  return (
    <select
      className="input w-full sm:w-72"
      aria-label="Employee"
      value={value ?? ""}
      onChange={(e) => router.push(`/availability?person=${e.target.value}&date=${date}`)}
    >
      <option value="" disabled>
        Pick an employee
      </option>
      {allowAll && <option value="all">All employees</option>}
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
