import { loadLanes } from './data/assets';
import type { Globe } from './globe';
import { Handles } from './map/handles';
import { GoalMarker } from './map/markers';
import type { LonLat } from './route/arc';
import { arrivalAt, averageSpeed, speedAhead } from './route/arrival';
import { likelyShipTime } from './route/clocks';
import { Passage } from './route/passage';
import { Router } from './route/router';
import { Way } from './route/way';
import { choose, settings } from './settings';
import { formatPosition } from './ship/voyage';
import type { ShipWatch } from './ship/watch';
import type { Place, Ui } from './ui/panels';
import { answerText, boundText, RouteSheet, type RouteFacts } from './ui/route-sheet';

interface Room {
  watch: ShipWatch;
  globe: Globe;
  ui: Ui;
  /** A few words over the map. */
  say(text: string): void;
  /** Opens the list of ports, for the one that the ship is bound for. */
  findPort(): void;
  closePlace(): void;
  /** Leaves Ship view, if it is open. */
  toMap(): void;
  /** Nothing covers the map. */
  mapInSight(): boolean;
}

/** What the owner sees of the route and does with it: the line with its rings on the map, the sheet, and the words on the card. */
export class RouteDesk {
  /** The owner is moving the route. Everything else waits. */
  moving = false;
  private readonly passage: Passage;
  private readonly sheet: RouteSheet;
  private readonly handles: Handles;
  private readonly goal: GoalMarker;
  /** What the map shows now. */
  private line: LonLat[] | null = null;
  private way: Way | null = null;
  /** The map shall show the whole route as soon as it can be seen. */
  private flying = false;

  constructor(private readonly room: Room) {
    const { watch, globe, ui } = room;
    this.passage = new Passage(new Router(loadLanes), () => watch.at(watch.now()), settings, choose);
    this.goal = new GoalMarker(globe.map);
    this.handles = new Handles(globe.map, () => ui.moverHeight, {
      trying: (via) => void this.passage.tryOut(via),
      moved: (via) => void this.moveTo(via),
      dropped: () => this.passage.forget(),
    });
    this.sheet = new RouteSheet(ui.sheets, () => this.facts(), {
      port: room.findPort,
      speed: (kn) => this.passage.setSpeed(kn),
      shipTime: (shipTime) => choose({ shipTime }),
      avoid: async (change) => {
        const answer = await this.passage.avoid(change);
        if (answer === 'found') this.show();
        return answerText(answer, settings.route?.to.name ?? '', { ...settings.avoid, ...change });
      },
      move: () => this.move(),
      remove: () => this.passage.remove(),
    });
  }

  open(): void {
    this.sheet.open();
  }

  /** The ship is bound for this place. */
  async sailTo({ lon, lat, name = formatPosition(lat, lon).join(' '), country = '' }: Place): Promise<void> {
    const { room } = this;
    room.say('Looking for a way there');
    const answer = await this.passage.sailTo({ lon, lat, name, country });
    const trouble = answerText(answer, name, settings.avoid);
    if (trouble) room.say(trouble);
    if (answer !== 'found') return;
    room.closePlace();
    room.toMap();
    this.show();
    const text = this.text(this.facts());
    if (text) room.say(`${text.where}\n${text.when}`);
  }

  undo(): void {
    void this.moveTo(null);
  }

  /** The route is where the owner wants it. False when it was not being moved. */
  done(): boolean {
    if (!this.moving) return false;
    this.moving = false;
    this.passage.settle();
    this.handles.show(null);
    this.room.ui.setMoving(false);
    return true;
  }

  /** Every frame. */
  update(): void {
    const { globe } = this.room;
    this.follow();
    this.goal.update(globe.weather);
    if (this.moving && !settings.route) this.done();
    if (!this.flying || !this.room.mapInSight()) return;
    this.flying = false;
    const left = this.left();
    if (left) globe.toWay(left);
  }

  /** The words on the card, in the menu, in the sheet, and on the panel while the route is being moved. */
  write(): void {
    const { ui, globe } = this.room;
    const facts = this.facts();
    const text = this.text(facts);
    ui.setRoute(facts && { name: facts.goal.name, text });
    // While the map is on its way there are no rings, but there will be.
    if (this.moving) ui.setMoving(true, this.passage.canUndo, this.handles.any || globe.map.isMoving(), text);
    if (ui.sheets.shown === 'route') this.sheet.look();
  }

  /** The map shows what the passage says. */
  private follow(): void {
    const { line } = this.passage;
    if (line === this.line) return;
    this.line = line;
    this.way = line && new Way(line);
    this.room.watch.way = this.way;
    this.goal.put(settings.route?.to ?? null);
  }

  private facts(): RouteFacts | null {
    this.follow();
    const { way, room: { watch } } = this;
    const { route, avoid, shipTime } = settings;
    if (!route || !way) return null;
    const now = watch.now();
    const ship = watch.at(now);
    const average = averageSpeed(watch.track, now);
    const speed = speedAhead(route.speedKn, average, ship?.speedKn ?? 0);
    const miles = ship && way.miles - way.nearest(ship).miles;
    return { goal: route.to, miles, arrival: miles === null ? null : arrivalAt(miles, speed.kn, now), speed, average, avoid, shipTime: shipTime ?? likelyShipTime((ship ?? route.to).lon), now };
  }

  private text(facts: RouteFacts | null): { where: string; when: string } | undefined {
    if (!facts || facts.miles === null) return undefined;
    const { goal: { name }, miles, arrival, now } = facts;
    return boundText({ name, miles, arrival }, now);
  }

  /** The way from the ship to the port. */
  private left(): LonLat[] | null {
    const { watch } = this.room;
    const ship = watch.at(watch.now());
    return this.way && (ship ? this.way.from(ship) : this.way).line;
  }

  private show(): void {
    this.follow();
    this.flying = true;
  }

  private move(): void {
    const { room } = this;
    room.closePlace();
    room.toMap();
    this.moving = true;
    this.show();
    this.write();
    this.rings();
  }

  /** Leads the route through these places, or takes back the last step. */
  private async moveTo(via: LonLat[] | null): Promise<void> {
    const answer = await (via ? this.passage.moveTo(via) : this.passage.undo());
    if (answer === 'none') this.room.say('No way by sea leads through there');
    if (answer === 'failed') this.room.say(answerText(answer, '', settings.avoid)!);
    if (this.moving) this.rings();
  }

  private rings(): void {
    this.follow();
    const { watch } = this.room;
    const ship = watch.at(watch.now());
    this.handles.show(this.way, this.passage.via, ship && this.way ? this.way.nearest(ship).miles : 0);
  }
}
