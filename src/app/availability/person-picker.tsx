"use client";

import { useRouter } from "next/navigation";

/** Picks whose availability to show. */
export function PersonPicker({ people, value, date }: { people: { id: number; name: string }[]; value?: number; date: string }) {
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
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
