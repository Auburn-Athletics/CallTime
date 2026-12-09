import { describe, expect, it } from "vitest";
import { gameNameWithSport } from "@/lib/game-import";

// Imported videoboard games are named with their sport (Jake, 2026-12-09).
describe("gameNameWithSport", () => {
  it("puts the sport in front of the opponent", () => {
    expect(gameNameWithSport("Alabama St", "Women's Basketball")).toBe("Women's Basketball vs Alabama St");
  });
  it("leaves a name that already starts with the sport", () => {
    expect(gameNameWithSport("Women's Basketball vs Alabama St", "Women's Basketball")).toBe("Women's Basketball vs Alabama St");
    expect(gameNameWithSport("women’s basketball vs. Alabama St", "Women's Basketball")).toBe("women’s basketball vs. Alabama St");
  });
  it("keeps an 'at' or 'vs.' the file already has", () => {
    expect(gameNameWithSport("at Alabama St", "Baseball")).toBe("Baseball at Alabama St");
    expect(gameNameWithSport("vs. Florida", "Baseball")).toBe("Baseball vs. Florida");
  });
  it("changes nothing without a sport", () => {
    expect(gameNameWithSport("Alabama St", null)).toBe("Alabama St");
    expect(gameNameWithSport("Alabama St", "  ")).toBe("Alabama St");
  });
  it("doesn't treat a longer sport name as the same sport", () => {
    expect(gameNameWithSport("Football Club", "Football")).toBe("Football Club");
    expect(gameNameWithSport("Footballers United", "Football")).toBe("Football vs Footballers United");
  });
});
