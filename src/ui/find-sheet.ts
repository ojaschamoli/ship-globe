import type { Finder, Hit } from './find';
import { ICONS } from './icons';
import type { Place } from './panels';
import type { Sheets } from './sheets';

/** What the list says about one place. */
export function hitText({ name, other, country, miles }: Hit) {
  const far = miles === undefined ? '' : `${miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString('en')} nm`;
  return { name, below: other ? `${other}, ${country}` : country, far };
}

const SHEET = `
<form class="find-head" role="search" autocomplete="off">
  <input inputmode="search" enterkeyhint="search" autocapitalize="words" spellcheck="false" aria-label="Port or city" placeholder="Port or city" />
  <button type="button" data-do="closeSheets" aria-label="Close">${ICONS.close}</button>
</form>
<p class="find-note" role="status"></p>
<div class="hits"></div>`;

/** Finds a port or a city by its name, without internet. */
export class FindSheet {
  private readonly input: HTMLInputElement;
  private readonly note: HTMLElement;
  private readonly list: HTMLElement;
  private readonly sheet: HTMLElement;
  private finder?: Finder;
  private hits: Hit[] = [];
  private bound = false;

  /**
   * @param load reads the list of all places, once
   * @param near where distances are counted from, if anybody knows
   * @param found gets the place, and whether the ship is bound for it
   */
  constructor(
    private readonly sheets: Sheets,
    private readonly load: () => Promise<Finder>,
    private readonly near: () => Place | null,
    found: (hit: Hit, bound: boolean) => void,
  ) {
    this.sheet = sheets.add('find', 'Find a port or a city', SHEET, true);
    this.input = this.sheet.querySelector('input')!;
    this.note = this.sheet.querySelector('.find-note')!;
    this.list = this.sheet.querySelector('.hits')!;
    const take = (hit?: Hit): void => {
      if (!hit) return;
      sheets.close();
      found(hit, this.bound);
    };
    this.input.addEventListener('input', () => this.write());
    this.sheet.querySelector('form')!.addEventListener('submit', (event) => {
      event.preventDefault();
      take(this.hits[0]);
    });
    this.list.addEventListener('click', (event) => take(this.hits[[...this.list.children].indexOf((event.target as HTMLElement).closest('button')!)]));
    // Whoever reads on needs the room that the keyboard takes.
    this.list.addEventListener('touchmove', () => this.input.blur(), { passive: true });
  }

  /** @param bound the owner is looking for the port that the ship is bound for */
  async open(bound = false): Promise<void> {
    this.bound = bound;
    this.input.value = '';
    this.write();
    this.sheets.show('find');
    this.finder ??= await this.load();
    this.write();
  }

  private write(): void {
    const { finder } = this;
    const typed = !!this.input.value.trim();
    const near = this.near() ?? undefined;
    this.hits = finder?.search(this.input.value, near) ?? [];
    this.list.replaceChildren(...this.hits.map(row));
    this.sheet.scrollTop = 0;
    if (!finder) this.note.textContent = 'Loading the list of ports';
    else if (!this.hits.length) this.note.textContent = typed ? 'No port or city with this name. Type only the beginning, or try another spelling.' : 'Type the beginning of a name.';
    else if (this.bound && !typed) this.note.textContent = 'Which port is your ship bound for?';
    else this.note.textContent = !near ? '' : typed ? 'Distances are in a straight line' : 'The nearest ports, in a straight line';
  }
}

function row(hit: Hit): HTMLElement {
  const { name, below, far } = hitText(hit);
  const button = document.createElement('button');
  button.innerHTML = `${ICONS[hit.kind]}<b></b><small></small><i></i>`;
  [name, below, far].forEach((text, i) => (button.children[i + 1].textContent = text));
  button.setAttribute('aria-label', [`${name}, ${hit.kind}`, below, far].filter(Boolean).join(', '));
  return button;
}
