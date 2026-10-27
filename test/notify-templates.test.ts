import { describe, expect, it } from "vitest";
import { emailHtml, emailText, fillTemplate, pushText, STARTER_TEMPLATES, withStarters } from "@/lib/notify-templates";

const data = {
  firstName: "Taylor",
  lastName: "Nguyen",
  sender: "Alex Rivera",
  title: "Your schedule changed",
  details: "Fri, Oct 23: Soccer, Camera, 4:30p – 8p",
  link: "https://calltime.example/my/abc",
  shifts: [{ title: "Soccer vs. Coastal State", position: "Camera", startsAt: "2026-10-23 16:30:00", endsAt: "2026-10-23 20:00:00", venue: null }],
};

describe("notification templates", () => {
  it("fills placeholders and writes shifts as blocks", () => {
    const body = fillTemplate(STARTER_TEMPLATES.published.body, data);
    expect(body).toContain("Hi Taylor,");
    expect(body).toContain("Alex Rivera has posted your upcoming work schedule.");
    expect(body).toContain("Camera\n4:30p – 8p\n10/23/2026\n--\nSoccer vs. Coastal State");
    expect(fillTemplate("{unknown} {last_name}", data)).toBe("{unknown} Nguyen");
  });

  it("turns [Label](link) into a link in HTML, label: url in text, and the label in a push", () => {
    const text = fillTemplate("Hi <b>{first_name}</b>\n[Schedule]({link})", data);
    expect(emailHtml(text)).toContain('<a href="https://calltime.example/my/abc" style="color:#1d9bd1">Schedule</a>');
    expect(emailHtml(text)).toContain("&lt;b&gt;Taylor&lt;/b&gt;");
    expect(emailText(text)).toContain("Schedule: https://calltime.example/my/abc");
    expect(pushText(text)).toBe("Hi <b>Taylor</b>\nSchedule");
    expect(emailText(fillTemplate("[Open]({link})", { ...data, link: "" }))).toBe("Open");
  });

  it("keeps saved wording over the starters and fills in anything missing", () => {
    const t = withStarters({ changed: { subject: "Heads up" } });
    expect(t.changed.subject).toBe("Heads up");
    expect(t.changed.body).toBe(STARTER_TEMPLATES.changed.body);
    expect(t.published).toEqual(STARTER_TEMPLATES.published);
  });
});
