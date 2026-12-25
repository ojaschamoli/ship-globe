/** What the app shows, and which public forecast each layer comes from. */

/** deck: the clouds as seen from space, for the planet. sky: those over the ship at three heights, for Ship view. */
export type LayerId = 'wind' | 'gusts' | 'waves' | 'swell' | 'currents' | 'rain' | 'clouds' | 'air' | 'sea' | 'pressure' | 'deck' | 'sky';
export type Opinion = 'first' | 'second';
export type ModelId =
  | 'ecmwf_ifs025'
  | 'ecmwf_wam025'
  | 'ncep_gfs013'
  | 'ncep_gfs025'
  | 'ncep_gfswave025'
  | 'meteofrance_currents'
  | 'meteofrance_sea_surface_temperature'
  | 'jma_gsm';

export interface Model {
  /** For the button on the map. */
  name: string;
  /** For the settings. */
  full: string;
  /** The table of contents is at the end of a file, within this many bytes, and where it costs little the index of its variables. */
  tail: number;
  /** Half of its runs end early. The one before then fills the later days. */
  long?: true;
  /** How the rows and columns lie: from pole to pole, half a cell off, or a little short of the poles. */
  cells: 'poles' | 'centred' | 'short';
}

export const MODELS: Record<ModelId, Model> = {
  ecmwf_ifs025: { name: 'ECMWF', full: 'ECMWF weather', tail: 20_000, long: true, cells: 'poles' },
  ecmwf_wam025: { name: 'ECMWF', full: 'ECMWF waves', tail: 8_000, long: true, cells: 'poles' },
  ncep_gfs013: { name: 'GFS', full: 'GFS weather', tail: 5_000, cells: 'short' },
  ncep_gfs025: { name: 'GFS', full: 'GFS weather', tail: 6_000, cells: 'poles' },
  ncep_gfswave025: { name: 'GFS Wave', full: 'GFS waves', tail: 26_000, cells: 'poles' },
  meteofrance_currents: { name: 'Météo-France', full: 'Météo-France currents', tail: 1_000, cells: 'centred' },
  meteofrance_sea_surface_temperature: { name: 'Météo-France', full: 'Météo-France sea temperature', tail: 12_000, cells: 'centred' },
  jma_gsm: { name: 'JMA', full: 'JMA clouds', tail: 43_000, long: true, cells: 'poles' },
};

export interface Recipe {
  model: ModelId;
  vars: string[];
}

const WIND = ['wind_u_component_10m', 'wind_v_component_10m'];
const WAVES = ['wave_height', 'wave_direction', 'wave_period'];
const HEIGHTS = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'];

export const RECIPES: Record<LayerId, { first: Recipe; second?: Recipe }> = {
  wind: { first: { model: 'ecmwf_ifs025', vars: WIND }, second: { model: 'ncep_gfs013', vars: WIND } },
  gusts: { first: { model: 'ncep_gfs025', vars: ['wind_gusts_10m'] } },
  waves: { first: { model: 'ecmwf_wam025', vars: WAVES }, second: { model: 'ncep_gfswave025', vars: WAVES } },
  // The height of all waves tells where there is sea: without swell the swell height is 0, as on land.
  swell: { first: { model: 'ncep_gfswave025', vars: ['swell_wave_height', 'swell_wave_direction', 'swell_wave_period', 'wave_height'] } },
  currents: { first: { model: 'meteofrance_currents', vars: ['ocean_u_current', 'ocean_v_current'] } },
  rain: { first: { model: 'ecmwf_ifs025', vars: ['precipitation'] }, second: { model: 'ncep_gfs013', vars: ['precipitation'] } },
  clouds: { first: { model: 'ecmwf_ifs025', vars: ['cloud_cover'] }, second: { model: 'ncep_gfs013', vars: ['cloud_cover'] } },
  air: { first: { model: 'ecmwf_ifs025', vars: ['temperature_2m'] }, second: { model: 'ncep_gfs013', vars: ['temperature_2m'] } },
  sea: { first: { model: 'meteofrance_sea_surface_temperature', vars: ['sea_surface_temperature'] } },
  pressure: { first: { model: 'ecmwf_ifs025', vars: ['pressure_msl'] }, second: { model: 'ncep_gfs025', vars: ['pressure_msl'] } },
  deck: { first: { model: 'jma_gsm', vars: HEIGHTS } },
  sky: { first: { model: 'ecmwf_ifs025', vars: HEIGHTS }, second: { model: 'ncep_gfs013', vars: HEIGHTS } },
};

export const recipeOf = (layer: LayerId, opinion: Opinion): Recipe => RECIPES[layer][opinion] ?? RECIPES[layer].first;

/** Hours between the steps of a layer: in the first three days, after that, and at any time for the whole planet. */
export const EVERY: Record<LayerId, [near: number, far: number, planet: number]> = {
  wind: [3, 6, 6], gusts: [3, 6, 6], rain: [3, 6, 6], clouds: [3, 6, 6], pressure: [3, 6, 6], sky: [3, 6, 6],
  // Three hours, because these include the tides. Nobody sees those from far away, and the files are the largest.
  currents: [3, 6, 24],
  // These change slowly.
  waves: [6, 6, 6], swell: [6, 6, 6], air: [6, 6, 6], deck: [6, 6, 6], sea: [24, 24, 24],
};
