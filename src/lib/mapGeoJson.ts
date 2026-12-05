import chinaGeoJson from "../data/china-provinces.json";

interface MapProvinceProperties {
  adcode: number | string;
  name?: string;
}

export interface ChinaMapFeature {
  type: "Feature";
  properties: MapProvinceProperties;
  geometry: unknown;
}

export interface ChinaMapGeoJson {
  type: "FeatureCollection";
  features: ChinaMapFeature[];
}

export const CHINA_GEO_JSON = chinaGeoJson as ChinaMapGeoJson;
