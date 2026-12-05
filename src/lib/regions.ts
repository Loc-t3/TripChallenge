import pcaData from "../data/pca-code.json";
import specialAreaData from "../data/hk-mo-tw.json";

interface RawDivisionNode {
  code: string;
  name: string;
  children?: RawDivisionNode[];
}

export interface CountyOption {
  code: string;
  name: string;
}

export interface CityOption {
  code: string;
  name: string;
  provinceCode: string;
  provinceName: string;
  counties: CountyOption[];
}

export const MUNICIPALITY_PROVINCE_CODES = new Set([
  "110000",
  "120000",
  "310000",
  "500000",
]);

export function isMunicipalityCity(city: CityOption): boolean {
  return (
    MUNICIPALITY_PROVINCE_CODES.has(city.provinceCode) &&
    city.code === city.provinceCode
  );
}

export interface ProvinceOption {
  code: string;
  name: string;
  cities: CityOption[];
  hasDrawData: boolean;
}

type SpecialAreaData = Record<string, Record<string, string[]>>;

const rawProvinces = pcaData as RawDivisionNode[];
const rawSpecialAreas = specialAreaData as SpecialAreaData;

const MUNICIPALITY_CODES = new Set(["11", "12", "31", "50"]);
const SPECIAL_PROVINCE_CODES: Record<string, string> = {
  香港特别行政区: "810000",
  澳门特别行政区: "820000",
  台湾省: "710000",
};

function padCode(code: string): string {
  return code.padEnd(6, "0");
}

const FUNCTIONAL_AREA_PATTERN =
  /(?:开发区|管理区|工业园区|保税区|示范区|旅游度假区|试验区|合作区|科技园区)$/;

function isFormalCounty(county: CountyOption): boolean {
  return !FUNCTIONAL_AREA_PATTERN.test(county.name);
}
function uniqueCounties(counties: CountyOption[]): CountyOption[] {
  const seen = new Set<string>();
  return counties.filter((county) => {
    if (seen.has(county.code)) {
      return false;
    }
    seen.add(county.code);
    return true;
  });
}

function normalizeMainlandProvince(raw: RawDivisionNode): ProvinceOption {
  const provinceCode = padCode(raw.code);
  const provinceName = raw.name;

  if (MUNICIPALITY_CODES.has(raw.code)) {
    const counties = uniqueCounties(
      (raw.children ?? []).flatMap((cityNode) =>
        (cityNode.children ?? []).map((countyNode) => ({
          code: countyNode.code,
          name: countyNode.name,
        })),
      ),
    ).filter(isFormalCounty);

    const city: CityOption = {
      code: provinceCode,
      name: provinceName,
      provinceCode,
      provinceName,
      counties,
    };

    return {
      code: provinceCode,
      name: provinceName,
      cities: [city],
      hasDrawData: counties.length > 0,
    };
  }

  const cities = (raw.children ?? []).map((cityNode) => ({
    code: padCode(cityNode.code),
    name: cityNode.name,
    provinceCode,
    provinceName,
    counties: (cityNode.children ?? [])
      .map((countyNode) => ({
        code: countyNode.code,
        name: countyNode.name,
      }))
      .filter(isFormalCounty),
  }));

  return {
    code: provinceCode,
    name: provinceName,
    cities,
    hasDrawData: cities.some((city) => city.counties.length > 0),
  };
}

function normalizeSpecialProvince(
  name: string,
  provinceCode: string,
  cityData: Record<string, string[]>,
): ProvinceOption {
  const provincePrefix = provinceCode.slice(0, 2);
  const cities = Object.entries(cityData).map(([cityName, countyNames], cityIndex) => {
    const cityCode = `${provincePrefix}${String(cityIndex + 1).padStart(2, "0")}00`;

    return {
      code: cityCode,
      name: cityName,
      provinceCode,
      provinceName: name,
      counties: countyNames.map((countyName, countyIndex) => ({
        code: `${provincePrefix}${String(cityIndex + 1).padStart(2, "0")}${String(
          countyIndex + 1,
        ).padStart(2, "0")}`,
        name: countyName,
      })),
    };
  });

  return {
    code: provinceCode,
    name,
    cities,
    hasDrawData: cities.some((city) => city.counties.length > 0),
  };
}

const normalizedMainland = rawProvinces.map(normalizeMainlandProvince);
const normalizedSpecial = Object.entries(rawSpecialAreas).map(([name, cityData]) => {
  const code = SPECIAL_PROVINCE_CODES[name];
  if (!code) {
    throw new Error(`Missing province code for ${name}`);
  }
  return normalizeSpecialProvince(name, code, cityData);
});

const provinceByCode = new Map<string, ProvinceOption>();
for (const province of [...normalizedMainland, ...normalizedSpecial]) {
  provinceByCode.set(province.code, province);
}

export const CHINA_PROVINCES: ProvinceOption[] = [...normalizedMainland, ...normalizedSpecial].sort((left, right) => left.code.localeCompare(right.code));

const provinceMap = new Map(CHINA_PROVINCES.map((province) => [province.code, province]));
const cityMap = new Map<string, CityOption>();

for (const province of CHINA_PROVINCES) {
  for (const city of province.cities) {
    cityMap.set(city.code, city);
  }
}

export function getProvince(code: string): ProvinceOption | undefined {
  return provinceMap.get(code);
}

export function getCity(code: string): CityOption | undefined {
  return cityMap.get(code);
}

export function getCityCandidates(
  mode: "nationwide" | "provinces",
  provinceCodes: string[],
): CityOption[] {
  const selectedCodes = new Set(provinceCodes);

  return CHINA_PROVINCES.filter(
    (province) => mode === "nationwide" || selectedCodes.has(province.code),
  )
    .flatMap((province) => province.cities)
    .filter((city) => city.counties.length > 0);
}
