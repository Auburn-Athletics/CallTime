import { describe, expect, it } from "vitest";
import { milesBetween, nearestPlace, parseCoords } from "./geo";

const office = { id: "1", name: "Office", address: "", lat: 32.6025, lng: -85.4897 };
const stadium = { id: "2", name: "Stadium", address: "", lat: 32.6024, lng: -85.4891 };

describe("auto clock-out distances", () => {
  it("measures miles between two points", () => {
    // Auburn, AL to Montgomery, AL is about 50 miles as the crow flies.
    expect(milesBetween({ lat: 32.6099, lng: -85.4808 }, { lat: 32.3668, lng: -86.3 })).toBeGreaterThan(48);
    expect(milesBetween({ lat: 32.6099, lng: -85.4808 }, { lat: 32.3668, lng: -86.3 })).toBeLessThan(52);
  });

  it("finds the nearest place", () => {
    const near = nearestPlace([office, stadium], { lat: 32.6024, lng: -85.489 });
    expect(near?.place.name).toBe("Stadium");
    expect(near!.miles).toBeLessThan(0.05);
  });

  it("reads typed coordinates", () => {
    expect(parseCoords("32.6024, -85.4891")).toEqual({ lat: 32.6024, lng: -85.4891 });
    expect(parseCoords("251 S Donahue Dr")).toBeNull();
    expect(parseCoords("123, 45")).toBeNull();
  });
});
