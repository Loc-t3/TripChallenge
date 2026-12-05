import {
  CHINA_PROVINCES,
  getCity,
  getCityCandidates,
  isMunicipalityCity,
  type CityOption,
  type CountyOption,
} from "./regions";

export type TripSelectionMode = "nationwide" | "provinces";
export type TripPhase = "selecting" | "city-result" | "county-result" | "final";

export interface TripScope {
  mode: TripSelectionMode;
  provinceCodes: string[];
}

export interface TripState {
  revision: number;
  phase: TripPhase;
  scope: TripScope;
  city?: CityOption;
  county?: CountyOption;
  cityUndoUsed: boolean;
  countyUndoUsed: boolean;
}

export interface TripTransition {
  state: TripState;
  error?: string;
}

export type RandomIndex = (exclusiveMax: number) => number;

export function createInitialTripState(): TripState {
  return {
    revision: 0,
    phase: "selecting",
    scope: {
      mode: "nationwide",
      provinceCodes: [],
    },
    cityUndoUsed: false,
    countyUndoUsed: false,
  };
}

export function cryptoRandomIndex(exclusiveMax: number): number {
  if (!Number.isInteger(exclusiveMax) || exclusiveMax <= 0) {
    throw new Error("exclusiveMax must be a positive integer");
  }

  const range = 0x1_0000_0000;
  const limit = range - (range % exclusiveMax);
  const values = new Uint32Array(1);

  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);

  return values[0] % exclusiveMax;
}

function normalizeProvinceCodes(codes: string[]): string[] {
  const validCodes = new Set(CHINA_PROVINCES.map((province) => province.code));
  return [...new Set(codes)].filter((code) => validCodes.has(code)).sort();
}

function isSameScope(left: TripScope, right: TripScope): boolean {
  return (
    left.mode === right.mode &&
    left.provinceCodes.length === right.provinceCodes.length &&
    left.provinceCodes.every((code, index) => code === right.provinceCodes[index])
  );
}

function nextRevision(state: TripState): number {
  return state.revision + 1;
}

export function setTripScope(
  state: TripState,
  mode: TripSelectionMode,
  provinceCodes: string[],
): TripTransition {
  if (state.phase !== "selecting") {
    return { state, error: "当前阶段不能修改抽取范围。" };
  }

  const scope: TripScope = {
    mode,
    provinceCodes: mode === "nationwide" ? [] : normalizeProvinceCodes(provinceCodes),
  };

  if (isSameScope(state.scope, scope)) {
    return { state };
  }

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      scope,
    },
  };
}

export function drawCity(
  state: TripState,
  randomIndex: RandomIndex = cryptoRandomIndex,
): TripTransition {
  if (state.phase !== "selecting") {
    return { state, error: "当前阶段不能抽取城市。" };
  }

  if (state.scope.mode === "provinces" && state.scope.provinceCodes.length === 0) {
    return { state, error: "请至少选择一个省份。" };
  }

  const candidates = getCityCandidates(state.scope.mode, state.scope.provinceCodes);
  if (candidates.length === 0) {
    return { state, error: "当前范围内没有可抽取的城市。" };
  }

  const city = candidates[randomIndex(candidates.length)];
  const directToFinal = isMunicipalityCity(city);

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      phase: directToFinal ? "final" : "city-result",
      city,
      county: undefined,
    },
  };
}

export function drawCounty(
  state: TripState,
  randomIndex: RandomIndex = cryptoRandomIndex,
): TripTransition {
  if (state.phase !== "city-result" || !state.city) {
    return { state, error: "请先抽取城市。" };
  }

  if (state.city.counties.length === 0) {
    return { state, error: "该城市没有可继续抽取的县区。" };
  }

  const county = state.city.counties[randomIndex(state.city.counties.length)];

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      phase: "county-result",
      county,
    },
  };
}

export function undoCity(state: TripState): TripTransition {
  if (state.phase !== "city-result" || !state.city) {
    return { state, error: "当前没有可回溯的城市结果。" };
  }

  if (state.cityUndoUsed) {
    return { state, error: "本轮城市抽取的回溯机会已经使用。" };
  }

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      phase: "selecting",
      city: undefined,
      county: undefined,
      cityUndoUsed: true,
    },
  };
}

export function undoCounty(state: TripState): TripTransition {
  if (state.phase !== "county-result" || !state.county) {
    return { state, error: "当前没有可回溯的县区结果。" };
  }

  if (state.countyUndoUsed) {
    return { state, error: "本轮县区抽取的回溯机会已经使用。" };
  }

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      phase: "city-result",
      county: undefined,
      countyUndoUsed: true,
    },
  };
}

export function finishTrip(state: TripState): TripTransition {
  if (
    (state.phase !== "city-result" && state.phase !== "county-result") ||
    !state.city
  ) {
    return { state, error: "请先完成目的地抽取。" };
  }

  return {
    state: {
      ...state,
      revision: nextRevision(state),
      phase: "final",
    },
  };
}

export function canUndoCity(state: TripState): boolean {
  return state.phase === "city-result" && Boolean(state.city) && !state.cityUndoUsed;
}

export function canUndoCounty(state: TripState): boolean {
  return state.phase === "county-result" && Boolean(state.county) && !state.countyUndoUsed;
}

export function getDeepestDestination(state: TripState): {
  province: string;
  city: string;
  county?: string;
} | null {
  if (!state.city) {
    return null;
  }

  return {
    province: state.city.provinceName,
    city: state.city.name,
    county: state.county?.name,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCountyOption(value: unknown): value is CountyOption {
  return (
    isRecord(value) && typeof value.code === "string" && typeof value.name === "string"
  );
}

function parseCity(value: unknown): CityOption | null {
  if (
    !isRecord(value) ||
    typeof value.code !== "string" ||
    typeof value.name !== "string" ||
    typeof value.provinceCode !== "string" ||
    typeof value.provinceName !== "string" ||
    !Array.isArray(value.counties) ||
    !value.counties.every(isCountyOption)
  ) {
    return null;
  }

  return {
    code: value.code,
    name: value.name,
    provinceCode: value.provinceCode,
    provinceName: value.provinceName,
    counties: value.counties.map((county) => ({ ...county })),
  };
}

function parseScope(value: unknown): TripScope | null {
  if (
    !isRecord(value) ||
    (value.mode !== "nationwide" && value.mode !== "provinces") ||
    !Array.isArray(value.provinceCodes) ||
    !value.provinceCodes.every((code) => typeof code === "string")
  ) {
    return null;
  }

  return {
    mode: value.mode,
    provinceCodes: normalizeProvinceCodes(value.provinceCodes),
  };
}

export function parseTripState(value: unknown): TripState | null {
  if (
    !isRecord(value) ||
    !Number.isInteger(value.revision) ||
    (value.revision as number) < 0 ||
    !["selecting", "city-result", "county-result", "final"].includes(
      String(value.phase),
    ) ||
    typeof value.cityUndoUsed !== "boolean" ||
    typeof value.countyUndoUsed !== "boolean"
  ) {
    return null;
  }

  const scope = parseScope(value.scope);
  const city = value.city === undefined ? undefined : parseCity(value.city);
  const county = value.county === undefined ? undefined : isCountyOption(value.county)
    ? { ...value.county }
    : null;

  if (!scope || city === null || county === null) {
    return null;
  }

  if (
    (value.phase === "city-result" && !city) ||
    (value.phase === "county-result" && (!city || !county)) ||
    (value.phase === "final" && !city)
  ) {
    return null;
  }

  const state: TripState = {
    revision: value.revision as number,
    phase: value.phase as TripPhase,
    scope,
    city,
    county,
    cityUndoUsed: value.cityUndoUsed,
    countyUndoUsed: value.countyUndoUsed,
  };

  if (city) {
    const knownCity = getCity(city.code);
    if (!knownCity) {
      return null;
    }
  }

  return state;
}
