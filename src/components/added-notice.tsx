"use client";

import Link from "next/link";
import { useEffect } from "react";
import { toast } from "@/components/toaster";

/**
 * Says a person was added (Dec 1 list, Jake: note when an employee has been added successfully). A green note
 * stays on the page and a toast confirms it too; `another` adds a link back to the empty form.
 */
export function AddedNotice({ name, href, another = false }: { name: string; href: string; another?: boolean }) {
  useEffect(() => {
    toast(`${name} was added to staff`);
  }, [name]);
  return (
    <p role="status" className="mb-4 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
      <span>
        <span aria-hidden="true">✓ </span>
        <strong>{name}</strong> was added successfully.
      </span>
      <Link href={href} className="font-medium underline">
        Open profile
      </Link>
      {!another && (
        <Link href="/staff/new" className="font-medium underline">
          Add Another Person
        </Link>
      )}
    </p>
  );
}
