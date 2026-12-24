import { formatMoment } from './timeline';

/** The texts of the menu. */
export function aboutText(made: number, from: string, to: string): string {
  return `
<h2>About this preview</h2>
<p>The weather is real. It is a forecast saved on ${formatMoment(made)} UTC, for ten days. The ship is made up: it sails from ${from} to ${to}.</p>
<p>The finished app will show your own ship from the phone's GPS and load new weather by itself.</p>
<p>Not for navigation. The bridge has the real route, position and warnings.</p>
<h2>Where the data comes from</h2>
<ul>
  <li>Weather: Open-Meteo.com (CC BY 4.0), from ECMWF, NOAA and Météo-France with the Copernicus Marine Service</li>
  <li>Photos of the Earth by day and night: NASA</li>
  <li>Coastlines, ports and names: Natural Earth</li>
  <li>Stars: d3-celestial by Olaf Frohn</li>
  <li>Sea route: searoute-ts and Eurostat</li>
  <li>Map engine: MapLibre. Lettering: B612 by Airbus</li>
</ul>`;
}
