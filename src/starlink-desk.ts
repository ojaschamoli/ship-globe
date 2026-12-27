import { skyRotation, sunDirection } from './astro/sun';
import type { Globe } from './globe';
import type { Fleet } from './starlink/fleet';
import type { Lookout } from './starlink/lookout';
import { countAbove, type Eye, EARTH_KM, eyeAt, moved, STATE, sunlit, turned } from './starlink/orbit';
import type { Pass } from './starlink/passes';
import { listAge, type Supply } from './starlink/supply';
import { type Row, StarlinkPanel } from './ui/starlink-panel';
import { aboveText, emptyText, passFacts, passTime, passTitle, satelliteText, troubleText, whereText } from './ui/starlink-text';

/** Milliseconds between two numbers. Faster ones cannot be read. */
const READABLE = 1000;
/** Between two pictures of a planet that stands still. The satellites move by less than a pixel meanwhile. */
const SMOOTH = 100;

export interface Owner {
  lon: number;
  lat: number;
  /** Where the bow points, or null when they are not on a ship under way. */
  course: number | null;
}

interface Room {
  /** Holds everything on the screen. */
  screen: HTMLElement;
  globe: Globe;
  fleet: Fleet;
  supply: Supply;
  lookout: Lookout;
  /** Where the owner is, or will be. Null while nobody knows. */
  owner(ms: number): Owner | null;
  /** Percent of the sky. Undefined while the forecast is loading, null without one. */
  clouds(lon: number, lat: number, ms: number): number | null | undefined;
  /** Minutes that the clocks on board are ahead of UTC, if the owner has set them. */
  shipTime(): number | null;
  now(): number;
}

/** The Starlink page: every satellite around the planet, and when the owner can see one. */
export class StarlinkDesk {
  on = false;
  /** The map has made room for the satellites. */
  private begun = false;
  /** The satellite that the owner has tapped, by its number in the list. */
  private chosen: number | null = null;
  private written = 0;
  private drawn = 0;
  private readonly panel: StarlinkPanel;

  constructor(private readonly room: Room) {
    const { globe, screen } = room;
    this.panel = new StarlinkPanel(screen, {
      back: () => this.toOwner(),
      close: () => this.choose(null),
      sized: (covered) => this.on && (globe.covered = covered),
    });
    globe.satellites.onchosen = (place) => this.panel.setRing(place);
  }

  open(): void {
    this.on = true;
    this.begun = false;
    this.written = 0;
    void this.room.supply.look();
  }

  close(): void {
    if (this.begun) {
      this.choose(null);
      this.room.globe.endSatellites();
    }
    this.on = false;
  }

  /** Lets go of the satellite that was tapped. False when there is none. */
  release(): boolean {
    const had = this.chosen !== null;
    this.choose(null);
    return had;
  }

  /** The owner has tapped the planet. */
  tapped(x: number, y: number): void {
    this.choose(this.room.globe.satellites.hit(x, y));
  }

  toOwner(): void {
    const { room } = this;
    const owner = room.owner(room.now());
    if (owner) room.globe.toMiddle(owner.lon, owner.lat);
  }

  /**
   * The present moment.
   * @param at when this picture is made, in milliseconds
   * @returns true when it is time to draw the planet again
   */
  frame(at: number): boolean {
    const { room, panel } = this;
    const { globe, lookout } = room;
    const now = room.now();
    const owner = room.owner(now);
    if (!this.begun) {
      this.begun = true;
      globe.beginSatellites(owner?.lon ?? globe.map.getCenter().lng, owner?.lat ?? 12);
    }
    const { states } = lookout;
    if (states && states !== this.shown) {
      this.shown = states;
      globe.satellites.setStates(states.values, states.at);
    }
    if (!lookout.current && this.chosen !== null) this.choose(null);
    globe.showSatellites(now, owner && eyeAt(owner.lon, owner.lat, now, 0));
    if (at - this.written > READABLE) {
      this.written = at;
      void lookout.place();
      void lookout.look();
      const eye = owner && eyeAt(owner.lon, owner.lat, now);
      panel.setAbove(aboveText(states && eye && countAbove(states.values, (now - states.at) / 1000, eye)));
      this.writeList(now, owner);
      this.writeSatellite(now, owner);
    }
    const next = at - this.drawn >= SMOOTH || globe.map.isMoving();
    if (next) this.drawn = at;
    return next;
  }

  private shown: Lookout['states'] = null;

  private choose(satellite: number | null): void {
    const { room, panel } = this;
    this.chosen = satellite;
    room.globe.satellites.choose(satellite);
    const now = room.now();
    this.writeSatellite(now, room.owner(now));
    if (satellite === null) return panel.setRing(null);
    void room.fleet.around(satellite, now).then((line) => this.chosen === satellite && room.globe.satellites.choose(satellite, line));
  }

  private writeList(now: number, owner: Owner | null): void {
    const { room, panel } = this;
    const { chances } = room.lookout;
    const { list, trouble } = room.supply;
    const age = list ? listAge(list.at, now) : { text: '', approximate: false };
    const passes = chances?.passes.filter(({ until }) => until > now) ?? [];
    const why = !list
      ? troubleText(trouble)
      : !owner
        ? 'The app does not know where you are yet. The Ship page helps with that.'
        : !chances
          ? 'Looking for satellites that you can see'
          : passes.length
            ? ''
            : emptyText(chances);
    panel.setRows(passes.map((pass) => this.row(pass, now, age.approximate)), why, { text: age.text, warn: age.approximate });
  }

  private row(pass: Pass, now: number, approximate: boolean): Row {
    const { room } = this;
    const then = room.owner(pass.at);
    const { time, more } = passTime(pass.at, now, room.shipTime());
    return {
      title: passTitle(pass),
      easy: pass.easy,
      time,
      more: approximate ? `Approximate, ${more}` : more,
      where: whereText(pass.top, then?.course ?? null),
      facts: passFacts(pass, then && room.clouds(then.lon, then.lat, pass.at)),
    };
  }

  private writeSatellite(now: number, owner: Owner | null): void {
    const { chosen, room, panel } = this;
    const { states } = room.lookout;
    const sat = chosen === null ? null : room.fleet.sats?.[chosen];
    if (!sat || !states) return panel.setSatellite(null);
    const { values, at } = states;
    const place = turned(moved(values, chosen!, (now - at) / 1000), skyRotation(now));
    const speed = Math.hypot(...values.subarray(chosen! * STATE + 3, (chosen! + 1) * STATE)) * EARTH_KM;
    const eye: Eye | null = owner && eyeAt(owner.lon, owner.lat, now, 0);
    panel.setSatellite(satelliteText(sat, place, speed, eye, { lit: sunlit(place, sunDirection(now)), course: owner?.course ?? null }));
  }
}
