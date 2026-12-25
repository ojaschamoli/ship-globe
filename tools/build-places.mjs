// Makes the list of ports and cities for Find.
// Run: npm run data:places        Output: public/data/places.json
import { mkdir, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import * as shapefile from 'shapefile';
import { kilometres, lines, portIndex, tankerPorts } from './ports.mjs';

const OUT = new URL('../public/data/places.json', import.meta.url);
// Natural Earth. Public domain.
const EARTH = 'https://naturalearth.s3.amazonaws.com/10m_cultural/';

/** Biggest first. Ports that take tankers count as medium at least. */
const SIZES = ['Large', 'Medium', 'Small', 'Very Small'];
/** Ports of these countries are named with their state, as sailors do. */
const WITH_STATE = ['US', 'CA'];
/** A city with the name of a port this close is the same place. */
const SAME_KM = 30;

const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function earth(name) {
  const res = await fetch(`${EARTH}${name}.zip`);
  if (!res.ok) throw new Error(`${res.status} for ${name}`);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()), { filter: (file) => /\.(shp|dbf)$/.test(file.name) });
  const { features } = await shapefile.read(files[`${name}.shp`], files[`${name}.dbf`], { encoding: 'utf-8' });
  // Some of their texts are filled up with zeros.
  for (const { properties } of features) for (const key in properties) if (typeof properties[key] === 'string') properties[key] = properties[key].replace(/\0/g, '');
  return features;
}

/** Drops the local word for port, and writes the small words small. */
function tidy(name, code) {
  const word = { JP: 'Ko', TW: 'Kang', KR: 'Hang', KP: 'Hang', CN: 'Gang' }[code];
  return name
    .replace(/ *\(.*?\)/g, '')
    .replace(new RegExp(` ${word}$`), '')
    .replace(/ (De|Del|Of|Do|Da|Dos|Das|Di|Du|Des|On|In)(?= )/g, (small) => small.toLowerCase());
}

/** The state that a port is in, or the nearest one when the coast is drawn a little further in. */
function stateFinder(states) {
  const shapes = states.map(({ properties, geometry }) => ({
    code: properties.iso_a2,
    name: properties.name_en || properties.name,
    rings: geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat(),
  }));
  return ({ longitude: x, latitude: y, country_code: code }) => {
    let [best, name] = [Infinity, ''];
    for (const shape of shapes.filter((s) => s.code === code)) {
      let inside = false;
      for (const ring of shape.rings) {
        for (let i = 1; i < ring.length; i++) {
          const [[ax, ay], [bx, by]] = [ring[i - 1], ring[i]];
          if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
          const far = Math.hypot((ax - x) * Math.cos((y * Math.PI) / 180), ay - y);
          if (far < best) [best, name] = [far, shape.name];
        }
      }
      if (inside) return shape.name;
    }
    return name;
  };
}

const [index, tankers, renamed, cityFeatures, stateFeatures] = await Promise.all([
  portIndex(), tankerPorts(), lines('port-names.txt', ' | '), earth('ne_10m_populated_places'), earth('ne_10m_admin_1_states_provinces'),
]);
const stateOf = stateFinder(stateFeatures.filter((f) => WITH_STATE.includes(f.properties.iso_a2)));
const countryOf = new Map(index.map((p) => [p.country_code, p.country_name]));
const names = new Map(renamed.map(([old, code, name, others]) => [`${old}|${code}`, [name, ...(others?.split(', ') ?? [])]]));

const ports = index.map((p) => {
  const [name = tidy(p.name, p.country_code), ...others] = names.get(`${p.name}|${p.country_code}`) ?? [];
  names.delete(`${p.name}|${p.country_code}`);
  const all = [...others, p.name.replace(/ *\(.*?\)/g, ''), ...[...p.name.matchAll(/\((.*?)\)/g)].map((m) => m[1]), ...(p.alternate_name?.split(';') ?? [])].map((n) => n.trim());
  return { ...p, name, others: all, size: Math.max(0, SIZES.indexOf(p.harbor_size ?? 'Very Small')) };
});
if (names.size) throw new Error(`Not in the index: ${[...names.keys()].join(', ')}`);

for (const tanker of tankers) {
  if (tanker.code) {
    ports.push({ ...tanker, others: [], country_code: tanker.code, size: 1, tanker: true });
    continue;
  }
  const same = ports.filter((p) => kilometres(tanker, p) < 40 && [p.name, ...p.others].some((n) => plain(n) === plain(tanker.name)));
  if (!same.length) throw new Error(`Not in the index: ${tanker.name}. Give its country, or its other name in port-names.txt.`);
  for (const port of same) {
    Object.assign(port, { tanker: true, size: Math.min(port.size, 1) });
    if (plain(port.name) === plain(tanker.name)) port.name = tanker.name;
  }
}
ports.sort((a, b) => a.size - b.size || !!b.tanker - !!a.tanker);

const cities = cityFeatures
  .map(({ properties: p }) => ({
    name: p.NAME.replace(/^St\. +/, 'Saint ').replace(/^Ft\. +/, 'Fort ').replace(/^Mt\. +/, 'Mount '),
    others: [p.NAME_EN, ...(p.NAMEALT?.split(/[,;|]/).map((n) => n.trim()) ?? [])],
    latitude: p.LATITUDE, longitude: p.LONGITUDE, people: p.POP_MAX,
    country_code: p.ISO_A2, country: p.ADM0NAME, state: p.ADM1NAME?.replace('Québec', 'Quebec'),
  }))
  .filter((c) => {
    const known = [c.name, ...c.others].map(plain);
    return !ports.some((p) => kilometres(p, c) < SAME_KM && [p.name, ...p.others].some((n) => known.includes(plain(n))));
  })
  .sort((a, b) => b.people - a.people);

const countries = [];
function row(place, state) {
  const land = countryOf.get(place.country_code) ?? place.country;
  const country = WITH_STATE.includes(place.country_code) && state ? `${state}, ${land}` : land;
  if (!countries.includes(country)) countries.push(country);
  // Some of the other names are cut off, or only name the country.
  const known = new Set([place.name, land].map(plain));
  const others = place.others.filter((n) => plain(n).length > 2 && !known.has(plain(n)) && known.add(plain(n)));
  return [place.name, countries.indexOf(country), Number(place.longitude.toFixed(2)), Number(place.latitude.toFixed(2)), ...(others.length ? [others.join(';')] : [])];
}
const places = {
  ports: ports.map((p) => row(p, WITH_STATE.includes(p.country_code) ? stateOf(p) : '')),
  main: ports.filter((p) => p.size < 3).length,
  cities: cities.map((c) => row(c, c.state)),
  countries,
};
await mkdir(new URL('./', OUT), { recursive: true });
const text = JSON.stringify(places);
await writeFile(OUT, text);
console.log(`places.json: ${ports.length} ports (${places.main} of them more than very small), ${cities.length} cities, ${countries.length} countries and states, ${(text.length / 1e3).toFixed(0)} KB`);
