/** The last part of the menu. */
export function aboutText(sample: boolean): string {
  return `
<h2>About Ship Globe</h2>
${sample ? '<p>This is the page in a browser. The ship on it is made up.</p>' : '<p>The name of your ship and its position stay on this device.</p>'}
<p>Not for navigating the ship. The bridge has the real position, route and warnings.</p>
<h2>Where the data comes from</h2>
<ul>
  <li>Weather: Open-Meteo.com (CC BY 4.0), from ECMWF, NOAA, JMA and Météo-France with the Copernicus Marine Service</li>
  <li>Photos of the Earth by day and night: NASA</li>
  <li>Coastlines, ports and names: Natural Earth</li>
  <li>Stars: d3-celestial by Olaf Frohn</li>
  <li>Map engine: MapLibre. Lettering: B612 by Airbus</li>
</ul>`;
}
