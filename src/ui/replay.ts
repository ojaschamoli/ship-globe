import type { Scene } from '../log/replay';
import { ICONS } from './icons';
import { formatMinute } from './timeline';

const HOUR = 3_600_000;
/** Milliseconds between two numbers. Faster ones cannot be read. */
const READABLE = 100;
/** Steps of the slider. */
const STEPS = 1000;

const PANEL = `
<header><h2></h2><button data-do="closeReplay" aria-label="Close the replay">${ICONS.close}</button></header>
<div class="figures"><p><b></b><span></span></p><p><b></b><span>sea miles</span></p><p><b></b><span>knots</span></p></div>
<div class="run"><button class="play" data-do="playReplay"></button><input type="range" max="${STEPS}" aria-label="Moment of the voyage" /></div>`;

export function sceneText({ ms, miles, speedKn }: Pick<Scene, 'ms' | 'miles' | 'speedKn'>, playing: boolean): { day: string; hour: string; miles: string; knots: string } {
  const [day, hour] = formatMinute(playing ? Math.round(ms / HOUR) * HOUR : ms).split(', ');
  return { day, hour: `${hour} UTC`, miles: Math.round(miles).toLocaleString('en'), knots: speedKn.toFixed(1) };
}

const put = (element: Element, text: string): void => {
  if (element.textContent !== text) element.textContent = text;
};

/** The panel under a replay: date, miles and speed, Play and a slider. It takes the place of all others. */
export class ReplayPanel {
  /** The owner has a finger on the slider. */
  held = false;
  private readonly name: HTMLElement;
  private readonly numbers: HTMLElement[];
  private readonly button: HTMLElement;
  private readonly slider: HTMLInputElement;
  private written = 0;

  /** @param sized hears how high the panel is, also after the device was turned */
  constructor(ui: HTMLElement, { play, seek, close, sized }: { play(): void; seek(share: number): void; close(): void; sized(height: number): void }) {
    const panel = document.createElement('section');
    panel.className = 'film';
    panel.setAttribute('aria-label', 'Replay');
    panel.innerHTML = PANEL;
    ui.append(panel);
    this.name = panel.querySelector('h2')!;
    this.numbers = [...panel.querySelectorAll<HTMLElement>('.figures :is(b, span)')];
    this.button = panel.querySelector('.play')!;
    this.slider = panel.querySelector('input')!;
    panel.querySelector('[data-do=closeReplay]')!.addEventListener('click', close);
    this.button.addEventListener('click', play);
    this.slider.addEventListener('input', () => seek(Number(this.slider.value) / STEPS));
    this.slider.addEventListener('pointerdown', () => (this.held = true));
    for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => (this.held = false));
    new ResizeObserver(() => panel.offsetHeight && sized(panel.offsetHeight)).observe(panel);
  }

  set title(title: string) {
    this.name.textContent = title;
    this.held = false;
  }

  write(share: number, playing: boolean, scene: Scene): void {
    const { button, slider, numbers } = this;
    if (button.classList.toggle('playing', playing) !== (button.getAttribute('aria-label') === 'Pause') || !button.firstChild) {
      button.innerHTML = playing ? ICONS.pause : ICONS.play;
      button.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      this.written = 0;
    }
    if (!this.held) slider.value = String(share * STEPS);
    slider.style.setProperty('--share', share.toFixed(4));
    const now = performance.now();
    if (playing && !this.held && now - this.written < READABLE) return;
    this.written = now;
    const { day, hour, miles, knots } = sceneText(scene, playing);
    [day, hour, miles].forEach((text, i) => put(numbers[i], text));
    put(numbers[4], knots);
    slider.setAttribute('aria-valuetext', `${day}, ${hour}`);
  }
}
