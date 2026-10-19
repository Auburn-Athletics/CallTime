"use client";

import { useRouter } from "next/navigation";
import { PersonSelect } from "@/components/person-select";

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
    <div className="w-full sm:w-72">
      <PersonSelect
        label="Employee"
        placeholder="Pick an employee"
        value={value ? String(value) : ""}
        options={[...(allowAll ? [{ value: "all", label: "All employees" }] : []), ...people.map((p) => ({ value: String(p.id), label: p.name }))]}
        onChange={(v) => router.push(`/availability?person=${v}&date=${date}`)}
      />
    </div>
  );
}
