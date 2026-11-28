import { describe, expect, it } from "vitest";
import {
  estimateMinutes,
  haversineKm,
  simulatedWeather,
  simulateTrafficIncidents,
  totalPathKm,
  weatherLabel,
} from "./mapStudio";

describe("mapStudio spatial and simulation helpers", () => {
  it("calculates Haversine distances and multi-stop path length accurately", () => {
    const delhi = { lat: 28.6139, lng: 77.209 };
    const agra = { lat: 27.1767, lng: 78.0081 };
    const dist = haversineKm(delhi, agra);
    expect(dist).toBeGreaterThan(165);
    expect(dist).toBeLessThan(190);

    const total = totalPathKm([delhi, agra, delhi]);
    expect(total).toBeCloseTo(dist * 2, 3);
    expect(totalPathKm([delhi])).toBe(0);
  });

  it("estimates travel minutes by mode and produces simulated weather & traffic advisories", () => {
    const drive = estimateMinutes(60, "driving");
    const cycle = estimateMinutes(60, "cycling");
    const walk = estimateMinutes(60, "walking");
    expect(drive).toBeLessThan(cycle);
    expect(cycle).toBeLessThan(walk);

    expect(weatherLabel(0)).toBe("Clear sky");
    expect(weatherLabel(95)).toContain("Thunderstorm");

    const wx = simulatedWeather(28.61, 77.21);
    expect(wx.source).toBe("simulated");
    expect(wx.tempC).toBeGreaterThanOrEqual(-50);

    const noIncidents = simulateTrafficIncidents([{ lat: 28.61, lng: 77.21 }]);
    expect(noIncidents).toEqual([]);

    const incidents = simulateTrafficIncidents([
      { lat: 28.61, lng: 77.21 },
      { lat: 28.5, lng: 77.4 },
      { lat: 28.3, lng: 77.6 },
    ]);
    expect(incidents).toHaveLength(1);
    expect(incidents[0].source).toBe("simulated");
  });
});
