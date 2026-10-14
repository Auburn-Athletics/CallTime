import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { byDay, iconFor, weatherAt } = await import("./weather");

const hour = (start: string, temp: number, forecast = "Sunny", rain: number | null = 0) => ({
  startTime: `${start}:00:00-05:00`,
  endTime: `${start.slice(0, 11)}${String(Number(start.slice(11, 13)) + 1).padStart(2, "0")}:00:00-05:00`,
  isDaytime: true,
  temperature: temp,
  shortForecast: forecast,
  probabilityOfPrecipitation: { value: rain },
  windSpeed: "5 mph",
});

describe("weather", () => {
  it("finds the hour a call time falls in", () => {
    const hours = [hour("2026-10-14T15", 74), hour("2026-10-14T16", 72, "Chance Showers", 40)];
    expect(weatherAt(hours, "2026-10-14 16:30:00")).toMatchObject({ temp: 72, rain: 40, icon: "🌧️" });
    expect(weatherAt(hours, "2026-10-14 15:00:00")?.temp).toBe(74);
    expect(weatherAt(hours, "2026-10-15 15:00:00")).toBeNull();
  });

  it("folds day and night into one day with a high and low", () => {
    const days = byDay([
      { ...hour("2026-10-14T06", 80, "Mostly Sunny", 10), endTime: "2026-10-14T18:00:00-05:00" },
      { ...hour("2026-10-14T18", 60, "Partly Cloudy", 30), isDaytime: false, endTime: "2026-10-15T06:00:00-05:00" },
    ]);
    expect(days).toEqual([{ day: "2026-10-14", high: 80, low: 60, rain: 30, forecast: "Mostly Sunny", icon: "🌤️" }]);
  });

  it("picks a picture for the forecast", () => {
    expect(iconFor("Chance Showers And Thunderstorms")).toBe("⛈️");
    expect(iconFor("Partly Sunny")).toBe("⛅");
    expect(iconFor("Clear", false)).toBe("🌙");
  });
});
