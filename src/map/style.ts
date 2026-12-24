import type { ExpressionSpecification, ProjectionSpecification, StyleSpecification } from 'maplibre-gl';
import regular from '@fontsource/b612/files/b612-latin-400-normal.woff2?url';
import bold from '@fontsource/b612/files/b612-latin-700-normal.woff2?url';
import type { Journey } from './journey';

const LATIN = ['U+0000-00FF', 'U+0131', 'U+0152-0153', 'U+2000-206F'];
const absolute = (url: string): string => new URL(url, document.baseURI).href;

/** Appears together with the weather. The page sets 'weather' from 0 to 1 while zooming. */
const withWeather = (most: number): ExpressionSpecification => ['*', most, ['global-state', 'weather']];

/** A globe that flattens into a map while zooming in. */
export const projectionFor = (j: Journey): ProjectionSpecification => ({
  type: ['interpolate', ['linear'], ['zoom'], j.flatStart, 'vertical-perspective', j.flatEnd, 'mercator'],
});

/**
 * Photos, coastlines and names. Our own layers go in between: light above 'photo',
 * colours above 'photo', moving lines and the route below the names.
 */
export function buildStyle(j: Journey, photoSize: number): StyleSpecification {
  const name = (kind: string, size: number, color: string, more: object = {}) => ({
    type: 'symbol' as const,
    source: 'land',
    'source-layer': 'place',
    layout: {
      'text-field': ['get', 'name'] as ExpressionSpecification,
      'text-font': [kind === 'ocean' || kind === 'port' ? 'B612 Bold' : 'B612 Regular'],
      'text-size': size,
      'text-max-width': 7,
      'text-padding': 6,
      ...more,
    },
    paint: { 'text-color': color, 'text-halo-color': 'rgba(6, 18, 27, 0.72)', 'text-halo-width': 1.4, 'text-opacity': withWeather(1) },
  });
  /** Shows more important places first, and more of them closer in. */
  const upTo = (kind: string, offset: number): ExpressionSpecification => ['all', ['==', ['get', 'kind'], kind], ['<=', ['get', 'rank'], ['+', ['zoom'], offset]]];
  const point = (size: number, color: string, kind: string, offset: number) => ({
    type: 'circle' as const,
    source: 'land',
    'source-layer': 'place',
    filter: upTo(kind, offset),
    paint: { 'circle-radius': size, 'circle-color': color, 'circle-stroke-color': 'rgba(6, 18, 27, 0.85)', 'circle-stroke-width': 1.2, 'circle-opacity': withWeather(1), 'circle-stroke-opacity': withWeather(1) },
  });

  return {
    version: 8,
    state: { weather: { default: 0 } },
    projection: projectionFor(j),
    'font-faces': {
      'B612 Regular': [{ url: absolute(regular), 'unicode-range': LATIN }],
      'B612 Bold': [{ url: absolute(bold), 'unicode-range': LATIN }],
    },
    sources: {
      photo: { type: 'raster', tiles: ['own://photo/{z}/{x}/{y}'], tileSize: photoSize, maxzoom: 3 },
      land: { type: 'vector', tiles: ['own://land/{z}/{x}/{y}'], maxzoom: 6 },
      centres: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'photo', type: 'raster', source: 'photo', paint: { 'raster-fade-duration': 200, 'raster-resampling': 'linear' } },
      { id: 'land', type: 'fill', source: 'land', 'source-layer': 'land', layout: { visibility: 'none' }, paint: { 'fill-color': '#22353f', 'fill-opacity': withWeather(0.985), 'fill-antialias': false } },
      { id: 'border', type: 'line', source: 'land', 'source-layer': 'border', paint: { 'line-color': 'rgba(8, 20, 29, 0.55)', 'line-width': 0.8, 'line-opacity': withWeather(1) } },
      { id: 'coast', type: 'line', source: 'land', 'source-layer': 'coast', paint: { 'line-color': '#08141d', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.9, 7, 1.7], 'line-opacity': withWeather(0.9) } },
      { id: 'city-point', ...point(2.4, '#d9e4e8', 'city', -2) },
      { id: 'port-point', ...point(3, '#ffffff', 'port', 0.5) },
      { id: 'city', filter: upTo('city', -2), ...name('city', 12, '#dfe8eb', { 'text-anchor': 'left', 'text-offset': [0.6, 0], 'text-justify': 'left', 'symbol-sort-key': ['get', 'rank'] }) },
      { id: 'port', filter: upTo('port', 0.5), ...name('port', 12, '#ffffff', { 'text-variable-anchor': ['left', 'right', 'top'], 'text-radial-offset': 0.6, 'text-justify': 'auto', 'symbol-sort-key': ['get', 'rank'] }) },
      { id: 'sea', filter: upTo('sea', 0.5), ...name('sea', 13, '#cfe6f2') },
      { id: 'ocean', filter: ['==', ['get', 'kind'], 'ocean'], ...name('ocean', 16, '#e3f1f8') },
      {
        id: 'centres',
        type: 'symbol',
        source: 'centres',
        layout: {
          'text-field': ['format', ['get', 'letter'], { 'font-scale': 1.7 }, '\n', {}, ['get', 'hPa'], {}],
          'text-font': ['B612 Bold'],
          'text-size': 13,
          'text-line-height': 1.05,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(6, 18, 27, 0.8)', 'text-halo-width': 1.6, 'text-opacity': withWeather(1) },
      },
    ],
  };
}
