/** The last part of the menu. */
export const aboutText = (sample: boolean): string => `
<p>${sample ? 'This is the page in a browser. The ship on it is made up.' : 'The name of your ship and its position stay on this device.'}</p>
<p>Not for navigating the ship. The bridge has the real position, route and warnings.</p>`;

const link = (to: string, text: string): string => `<a href="${to}" target="_blank" rel="noopener">${text}</a>`;
const CC_BY = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');

/** Every source that asks to be named, with what was changed where the licence wants to know. */
export const CREDITS = `
<h2>Credits</h2>
<dl class="credits">
  <dt>Weather</dt>
  <dd>${link('https://open-meteo.com/', 'Weather data by Open-Meteo.com')}, ${CC_BY}, cut to the size that the map needs. The forecasts are by ECMWF, NOAA, JMA and Météo-France. Currents and sea temperature: generated using E.U. Copernicus Marine Service Information.</dd>
  <dt>Photos of the Earth</dt>
  <dd>NASA Blue Marble and Black Marble</dd>
  <dt>Coasts, cities and names</dt>
  <dd>${link('https://www.naturalearthdata.com/', 'Natural Earth')}</dd>
  <dt>Ports</dt>
  <dd>World Port Index of the US National Geospatial-Intelligence Agency, from ${link('https://github.com/aashishvanand/seaport-data-js', 'seaport-data-js')} by Aashish Vivekanand, ${CC_BY}, with tanker ports and names added</dd>
  <dt>Sea lanes and depths</dt>
  <dd>© European Union, Eurostat, from ${link('https://github.com/eurostat/searoute', 'SeaRoute')} (${link('https://eupl.eu/', 'EUPL 1.2')}) as shipped with searoute-ts, led around land and with rivers added. Depths: ETOPO1 by NOAA, from Terrain Tiles on AWS</dd>
  <dt>Land and water at the ports</dt>
  <dd>© ${link('https://esa-worldcover.org/', 'ESA WorldCover')} project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, ${CC_BY}, made into land and water only</dd>
  <dt>Satellites</dt>
  <dd>${link('https://celestrak.org/', 'CelesTrak')} by T.S. Kelso. Launch days: ${link('https://planet4589.org/', "Jonathan McDowell's space report")}, ${CC_BY}. How bright they are: measured by A. Mallama and others.</dd>
  <dt>Stars</dt>
  <dd>${link('https://github.com/ofrohn/d3-celestial', 'd3-celestial')} by Olaf Frohn, BSD licence, with the stars of the Hipparcos catalogue (ESA) and the outlines of the Milky Way by Jose R. Vieira</dd>
  <dt>Software</dt>
  <dd>MapLibre GL JS (BSD), three.js (MIT), Open-Meteo file reader (GPL 2), Astronomy Engine by Don Cross (MIT), satellite.js (MIT), Capacitor (MIT), time zones from tz-lookup (CC0)</dd>
  <dt>Lettering</dt>
  <dd>B612 by Airbus (SIL Open Font License)</dd>
</dl>
<button class="wide quiet" data-do="closeSheets">Close</button>`;
