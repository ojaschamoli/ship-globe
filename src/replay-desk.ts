import type { Globe } from './globe';
import type { Replay } from './log/replay';
import type { Voyage } from './log/voyages';
import { GoalMarker, type ShipMarker } from './map/markers';
import type { Ui } from './ui/panels';
import { ReplayPanel } from './ui/replay';

interface Room {
  /** Holds everything on the screen. */
  screen: HTMLElement;
  globe: Globe;
  marker: ShipMarker;
  ui: Ui;
  /** The owner has seen enough. */
  closed(): void;
}

/** Runs a voyage of the past over the planet, in place of the present ship and its weather. */
export class ReplayDesk {
  private film: Replay | null = null;
  /** The map has turned from the present to the past. */
  private begun = false;
  private line: [lon: number, lat: number][] = [];
  private names: (string | null)[] = [];
  private readonly panel: ReplayPanel;
  /** Where the ship set out, and where it arrived. */
  private readonly ports: GoalMarker[];

  constructor(private readonly room: Room) {
    this.panel = new ReplayPanel(room.screen.querySelector('#ui')!, {
      play: () => this.play(),
      seek: (share) => {
        this.film?.seek(share);
        room.globe.following = true;
      },
      close: () => void this.close(),
      sized: (height) => (room.globe.covered = { bottom: height, right: 0 }),
    });
    this.ports = [0, 1].map(() => new GoalMarker(room.globe.map, 'goal past'));
  }

  /** A replay is on the screen. The present waits. */
  get on(): boolean {
    return !!this.film;
  }

  open(film: Replay, title: string, { from, to }: Pick<Voyage, 'from' | 'to'>): void {
    this.film = film;
    this.begun = false;
    this.line = film.pieces.flatMap(({ points }) => points.map(([lon, lat]): [number, number] => [lon, lat]));
    // One name is enough when the ship came back to the same port.
    this.names = [from, to === from ? null : to];
    this.panel.title = title;
    this.panel.write(0, true, film.at(0));
    this.room.screen.classList.add('replaying');
  }

  /** Back to the present. False when there was no replay. */
  close(): boolean {
    const { film, room } = this;
    if (!film) return false;
    this.film = null;
    room.screen.classList.remove('replaying');
    if (this.begun) room.globe.endReplay();
    for (const port of this.ports) port.put(null);
    room.closed();
    return true;
  }

  /**
   * Shows the next moment.
   * @param seconds since the last picture
   * @returns false while everything stands still
   */
  frame(seconds: number): boolean {
    const { room: { globe, marker, ui }, panel } = this;
    const film = this.film!;
    if (!this.begun) this.begin(film);
    const { playing } = film;
    // The map is still on its way to the ship, or something else asks for the owner's eyes or finger.
    if (!globe.flying && !panel.held && !ui.sheets.shown) film.tick(seconds);
    const scene = film.at(film.share);
    const moved = globe.showReplay(scene.ms, scene.ship, seconds);
    marker.update(scene.ship, globe.weather);
    for (const port of this.ports) port.update(globe.weather);
    panel.write(film.share, film.playing, scene);
    ui.setNote(scene.note);
    // At the end, the whole way that the ship has come.
    if (playing && !film.playing && globe.following) globe.toWay(this.line);
    return playing || moved || globe.map.isMoving();
  }

  private begin(film: Replay): void {
    const { globe } = this.room;
    this.begun = true;
    globe.beginReplay(film.pieces, this.line);
    this.names.forEach((name, i) => this.ports[i].put(name === null ? null : { ...film.at(i).ship, name }));
    this.toShip(film);
  }

  private toShip(film: Replay): void {
    const { lon, lat } = film.at(film.share).ship;
    this.room.globe.toReplay(lon, lat);
  }

  private play(): void {
    const film = this.film!;
    const ended = film.share === 1;
    film.play(!film.playing);
    if (ended) this.toShip(film);
    else this.room.globe.following = true;
  }
}
