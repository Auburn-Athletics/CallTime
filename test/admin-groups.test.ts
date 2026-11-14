import { describe, expect, it } from "vitest";
import { ADMIN_GROUPS, adminHref, groupOf } from "@/lib/admin-groups";
import { SETTINGS_INDEX } from "@/lib/admin-index";

// Buttons inside Admin settings sections (Jake, 2026-11-02).
describe("admin settings buttons", () => {
  it("links each setting to the button it sits behind", () => {
    expect(adminHref("scheduling", "swaps")).toBe("/admin?section=scheduling&group=releases#swaps");
    expect(adminHref("scheduling", "late")).toBe("/admin?section=scheduling&group=clock#late");
    expect(adminHref("scheduling", "hours")).toBe("/admin?section=scheduling#hours");
    expect(adminHref("notifications", "birthdays")).toBe("/admin?section=notifications&group=push#birthdays");
    expect(adminHref(null, "logo")).toBe("/admin?section=customization#logo");
    expect(groupOf("scheduling", "graduation")).toBeNull();
  });

  it("finds every grouped setting in search, under its button", () => {
    for (const [section, groups] of Object.entries(ADMIN_GROUPS))
      for (const g of groups)
        for (const card of g.cards) {
          const entry = SETTINGS_INDEX.find((e) => e.href === adminHref(section, card));
          expect(entry, `${section} ${card}`).toBeTruthy();
          expect(entry!.where).toContain(g.label);
        }
  });
});
