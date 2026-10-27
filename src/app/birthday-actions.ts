"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { wishHappyBirthday } from "@/lib/birthday-wishes";
import { requireRole } from "@/lib/permissions";

/** Wish Happy Birthday on the Dashboard's birthday banner (Jake, 2026-10-27). */
export async function wishBirthday(personId: number) {
  const v = await requireRole("employee");
  const id = z.coerce.number().int().positive().safeParse(personId).data;
  if (!id) return { error: "Pick someone to wish a happy birthday." };
  const result = await wishHappyBirthday(v, id);
  revalidatePath("/");
  return result;
}
