import { describe, expect, it } from "vitest";
import { CHINA_PROVINCES, getCityCandidates } from "./regions";
import {
  createInitialTripState,
  drawCity,
  drawCounty,
  finishTrip,
  parseTripState,
  setTripScope,
  undoCity,
  undoCounty,
} from "./tripDraw";

const firstIndex = () => 0;

describe("region data", () => {
  it("contains all 34 province-level regions with drawable data", () => {
    expect(CHINA_PROVINCES).toHaveLength(34);
    expect(CHINA_PROVINCES.every((province) => province.hasDrawData)).toBe(true);
  });

  it("filters functional development zones and includes special regions", () => {
    const allCountyNames = CHINA_PROVINCES.flatMap((province) =>
      province.cities.flatMap((city) => city.counties.map((county) => county.name)),
    );

    expect(allCountyNames.some((name) => name.endsWith("高新技术产业开发区"))).toBe(false);
    expect(CHINA_PROVINCES.find((province) => province.code === "810000")?.name).toBe(
      "香港特别行政区",
    );
    expect(getCityCandidates("provinces", ["710000"]).length).toBeGreaterThan(0);
  });
  it("builds nationwide and province-scoped city pools", () => {
    const nationwide = getCityCandidates("nationwide", []);
    const beijingOnly = getCityCandidates("provinces", ["110000"]);

    expect(nationwide.length).toBeGreaterThan(300);
    expect(beijingOnly).toHaveLength(1);
    expect(beijingOnly[0].name).toBe("北京市");
  });
});

describe("trip draw state", () => {
  it("starts with a nationwide selection", () => {
    const state = createInitialTripState();

    expect(state.phase).toBe("selecting");
    expect(state.scope).toEqual({ mode: "nationwide", provinceCodes: [] });
  });

  it("rejects a city draw when no province is selected", () => {
    const initial = setTripScope(createInitialTripState(), "provinces", []);
    const result = drawCity(initial.state, firstIndex);

    expect(result.error).toBe("请至少选择一个省份。");
    expect(result.state.phase).toBe("selecting");
  });
  it("moves direct-administered municipalities straight to final", () => {
    const municipalities = [
      ["110000", "北京市"],
      ["120000", "天津市"],
      ["310000", "上海市"],
      ["500000", "重庆市"],
    ] as const;

    for (const [provinceCode, cityName] of municipalities) {
      const initial = setTripScope(
        createInitialTripState(),
        "provinces",
        [provinceCode],
      );
      const result = drawCity(initial.state, firstIndex);

      expect(result.state.phase).toBe("final");
      expect(result.state.city?.name).toBe(cityName);
      expect(result.state.county).toBeUndefined();
      expect(drawCounty(result.state, firstIndex).error).toBeTruthy();
      expect(parseTripState(result.state)).toEqual(result.state);
    }
  });
  it("draws a city and then a county", () => {
    const initial = setTripScope(createInitialTripState(), "provinces", ["130000"]);
    const cityResult = drawCity(initial.state, firstIndex);
    const countyResult = drawCounty(cityResult.state, firstIndex);

    expect(cityResult.state.phase).toBe("city-result");
    expect(cityResult.state.city?.name).toBe("石家庄市");
    expect(countyResult.state.phase).toBe("county-result");
    expect(countyResult.state.county?.name).toBe("长安区");
    expect(countyResult.state.revision).toBe(3);
  });

  it("allows one undo for each draw level", () => {
    const initial = setTripScope(createInitialTripState(), "provinces", ["130000"]);
    const cityResult = drawCity(initial.state, firstIndex);
    const undoCityResult = undoCity(cityResult.state);

    expect(undoCityResult.state.phase).toBe("selecting");
    expect(undoCityResult.state.city).toBeUndefined();
    expect(undoCityResult.state.cityUndoUsed).toBe(true);
    expect(undoCity(undoCityResult.state).error).toBeTruthy();

    const secondCity = drawCity(undoCityResult.state, firstIndex);
    const countyResult = drawCounty(secondCity.state, firstIndex);
    const undoCountyResult = undoCounty(countyResult.state);

    expect(undoCountyResult.state.phase).toBe("city-result");
    expect(undoCountyResult.state.county).toBeUndefined();
    expect(undoCountyResult.state.countyUndoUsed).toBe(true);
    expect(undoCounty(undoCountyResult.state).error).toBeTruthy();
  });

  it("finishes from either the city or county result", () => {
    const initial = setTripScope(createInitialTripState(), "provinces", ["130000"]);
    const cityResult = drawCity(initial.state, firstIndex);

    expect(finishTrip(cityResult.state).state.phase).toBe("final");
  });

  it("rejects invalid peer trip snapshots", () => {
    expect(parseTripState(null)).toBeNull();
    expect(parseTripState({ revision: 1, phase: "city-result" })).toBeNull();
  });

  it("round-trips a valid trip snapshot", () => {
    const initial = setTripScope(createInitialTripState(), "provinces", ["130000"]);
    const result = drawCity(initial.state, firstIndex);
    const parsed = parseTripState(result.state);

    expect(parsed).toEqual(result.state);
  });
});
