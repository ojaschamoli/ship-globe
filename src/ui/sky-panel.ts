import type { Size } from '../sky/look';
import { ICONS } from './icons';
import type { StateText } from './sky-text';

/** Something to align with, on a button. */
export interface TargetButton {
  name: string;
  where: string;
  /** It stands as high as the device points. */
  near: boolean;
}

/** What there is to read about something in the sky. */
export interface Story {
  title: string;
  about: string;
  story: string;
  best: string;
  where: string;
}

export interface Hands {
  look(look: 'dark' | 'camera'): void;
  red(): void;
  follow(): void;
  /** Again, or not after all. */
  align(): void;
  target(index: number): void;
  close(): void;
  /** One finger has moved. */
  pull(dx: number, dy: number): void;
  /** Two fingers have moved so many times further apart. */
  pinch(by: number): void;
  tap(x: number, y: number): void;
}

const PAGE = `
<div class="view">
  <video playsinline muted hidden></video>
  <canvas class="paint"></canvas>
  <canvas class="names" role="img" aria-label="The sky with its constellations"></canvas>
  <i class="cross" hidden></i>
</div>
<p class="lost" role="status" hidden></p>
<div class="looks" role="group" aria-label="Behind the lines">
  <button data-do="camera" aria-pressed="false">Camera</button><button data-do="dark" aria-pressed="false">Dark sky</button>
</div>
<button class="red-light" data-do="red" aria-pressed="false">Red</button>
<div class="foot">
  <div class="guide">
    <p class="state" role="status"><b></b><span></span></p>
    <p class="refused" role="alert"></p>
    <div class="targets"></div>
    <div class="ways">
      <button data-do="align">Align again</button><button data-do="follow">Follow this device</button>
    </div>
  </div>
  <div class="story" hidden>
    <header><h2></h2><button data-do="closeStory" aria-label="Close">${ICONS.close}</button></header>
    <p class="english"></p>
    <p class="tale"></p>
    <p class="best"></p>
    <p class="seat"></p>
  </div>
</div>`;

const put = (element: Element, text: string): void => {
  if (element.textContent !== text) element.textContent = text;
};

/** A finger that moves less than this many pixels, for less than so many milliseconds, has tapped. */
const STILL = 9;
const SHORT = 500;

/** Everything on the Sky page: the pictures, the buttons and the fingers on them. */
export class SkyPanel {
  readonly paint: HTMLCanvasElement;
  readonly names: HTMLCanvasElement;
  readonly video: HTMLVideoElement;
  size: Size = { width: 0, height: 0 };
  /** What the buttons and the panel cover, in pixels of the page. */
  covered: { x: number; y: number; width: number; height: number }[] = [];
  private readonly page: HTMLElement;

  constructor(screen: HTMLElement, hands: Hands) {
    this.page = document.createElement('section');
    this.page.className = 'page sky';
    this.page.setAttribute('aria-label', 'Sky');
    this.page.innerHTML = PAGE;
    screen.querySelector('#ui')!.after(this.page);
    this.paint = this.find<HTMLCanvasElement>('.paint');
    this.names = this.find<HTMLCanvasElement>('.names');
    this.video = this.find<HTMLVideoElement>('video');
    const does: Record<string, () => void> = {
      camera: () => hands.look('camera'), dark: () => hands.look('dark'), red: () => hands.red(),
      follow: () => hands.follow(), align: () => hands.align(), closeStory: () => hands.close(),
    };
    this.page.addEventListener('click', ({ target }) => {
      const button = (target as Element).closest('button');
      if (!button) return;
      if (button.dataset.do) does[button.dataset.do]();
      else hands.target([...button.parentElement!.children].indexOf(button));
    });
    this.listen(hands);
    const measured = new ResizeObserver(() => this.measure());
    for (const name of ['.view', '.foot', '.looks']) measured.observe(this.find(name));
  }

  setLook(look: 'dark' | 'camera', red: boolean): void {
    for (const [name, on] of [['camera', look === 'camera'], ['dark', look === 'dark'], ['red', red]] as const) this.find(`[data-do=${name}]`).setAttribute('aria-pressed', String(on));
  }

  /** @param text instead of a sky, or null when there is one */
  setLost(text: string | null): void {
    const lost = this.find('.lost');
    lost.hidden = text === null;
    put(lost, text ?? '');
    for (const name of ['.view', '.foot']) this.find(name).classList.toggle('away', text !== null);
  }

  /** @param targets to align with, or null while nobody wants to. @param refused why the last Align was no good */
  setGuide(state: StateText, refused: string, targets: TargetButton[] | null, ways: { align: 'Align again' | 'Cancel' | null; follow: boolean }): void {
    const line = this.find('.state');
    put(line.querySelector('b')!, state.title);
    put(line.querySelector('span')!, state.text);
    line.classList.toggle('warn', state.warn);
    line.hidden = !state.title && !state.text;
    put(this.find('.refused'), refused);
    const list = this.find('.targets');
    list.hidden = !targets?.length;
    const buttons = targets ?? [];
    while (list.children.length > buttons.length) list.lastElementChild!.remove();
    while (list.children.length < buttons.length) list.insertAdjacentHTML('beforeend', '<button><b></b><span></span></button>');
    buttons.forEach(({ name, where, near }, i) => {
      const button = list.children[i];
      put(button.querySelector('b')!, name);
      put(button.querySelector('span')!, where);
      button.classList.toggle('near', near);
    });
    const again = this.find('[data-do=align]');
    if (ways.align) put(again, ways.align);
    again.hidden = !ways.align;
    this.find('[data-do=follow]').hidden = !ways.follow;
    const some = !!ways.align || ways.follow;
    this.find('.ways').hidden = !some;
    this.find('.foot').hidden = !state.title && !state.text && !refused && !buttons.length && !some && !!this.find('.story').hidden;
  }

  setCross(shown: boolean): void {
    this.find('.cross').hidden = !shown;
  }

  setStory(story: Story | null): void {
    const box = this.find('.story');
    box.hidden = !story;
    if (story) this.find('.foot').hidden = false;
    this.find('.guide').hidden = !!story;
    if (!story) return;
    put(box.querySelector('h2')!, story.title);
    for (const [name, text] of [['.english', story.about], ['.tale', story.story], ['.best', story.best], ['.seat', story.where]]) {
      const line = box.querySelector<HTMLElement>(name)!;
      put(line, text);
      line.hidden = !text;
    }
  }

  private measure(): void {
    const { offsetWidth: width, offsetHeight: height } = this.find('.view');
    if (width) this.size = { width, height };
    const page = this.page.getBoundingClientRect();
    this.covered = ['.looks', '.red-light', '.foot'].flatMap((name) => {
      const box = this.page.querySelector(name)?.getBoundingClientRect();
      return box?.width ? [{ x: box.x - page.x, y: box.y - page.y, width: box.width, height: box.height }] : [];
    });
  }

  private listen(hands: Hands): void {
    const { names: ground } = this;
    const fingers = new Map<number, [x: number, y: number]>();
    let [moved, since] = [0, 0];
    const spread = (): number => {
      const [a, b] = [...fingers.values()];
      return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    ground.addEventListener('pointerdown', ({ pointerId, clientX, clientY, timeStamp }) => {
      ground.setPointerCapture(pointerId);
      if (!fingers.size) [moved, since] = [0, timeStamp];
      fingers.set(pointerId, [clientX, clientY]);
      if (fingers.size > 1) moved = Infinity;
    });
    ground.addEventListener('pointermove', ({ pointerId, clientX: x, clientY: y }) => {
      const before = fingers.get(pointerId);
      if (!before) return;
      const wide = spread();
      fingers.set(pointerId, [x, y]);
      moved += Math.hypot(x - before[0], y - before[1]);
      if (fingers.size === 1) {
        if (moved > STILL) hands.pull(x - before[0], y - before[1]);
      } else if (fingers.size === 2 && wide > 0) hands.pinch(spread() / wide);
    });
    const lift = ({ pointerId, clientX, clientY, timeStamp, type }: PointerEvent): void => {
      if (!fingers.delete(pointerId) || type === 'pointercancel' || fingers.size || moved > STILL || timeStamp - since > SHORT) return;
      const { x, y } = ground.getBoundingClientRect();
      hands.tap(clientX - x, clientY - y);
    };
    ground.addEventListener('pointerup', lift);
    ground.addEventListener('pointercancel', lift);
    ground.addEventListener('wheel', (event) => {
      event.preventDefault();
      hands.pinch(Math.exp(-event.deltaY / 500));
    }, { passive: false });
  }

  private find<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.page.querySelector<T>(selector)!;
  }
}
