/** One of several things to choose from, with a line about it. */
export const choice = (name: string, value: string, label: string, about: string): string =>
  `<label><input type="radio" name="${name}" value="${value}" /><b>${label}</b><span>${about}</span></label>`;

/** Panels that open over the map, one at a time. A tap beside them, Escape and Android's Back button close them. */
export class Sheets {
  private readonly veil: HTMLElement;
  private readonly sheets = new Map<string, HTMLElement>();
  private readonly backs = new Map<string, () => void>();
  private open: string | null = null;
  private wide = 0;

  /** @param changed hears which sheet is open now, or null */
  constructor(
    private readonly host: HTMLElement,
    private readonly changed: (open: string | null) => void,
  ) {
    this.veil = document.createElement('div');
    this.veil.className = 'veil';
    this.veil.hidden = true;
    host.append(this.veil);
    host.addEventListener('keydown', (event) => event.key === 'Escape' && this.close());
    host.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target === this.veil || target.closest('[data-do=closeSheets]')) this.close();
    });
    addEventListener('resize', () => this.resized());
  }

  /** Which one is open. */
  get shown(): string | null {
    return this.open;
  }

  /**
   * @param typing the sheet has fields: it opens at the top, clear of the keyboard
   * @param back opens the sheet to which this one leads back when it is closed. Without it, that is the map
   */
  add(id: string, label: string, html: string, typing = false, back?: () => void): HTMLElement {
    const sheet = document.createElement('div');
    sheet.className = typing ? 'sheet typing' : 'sheet';
    sheet.id = id;
    sheet.hidden = true;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', label);
    sheet.innerHTML = html;
    this.host.append(sheet);
    this.sheets.set(id, sheet);
    if (back) this.backs.set(id, back);
    return sheet;
  }

  show(id: string): void {
    if (this.open) this.sheets.get(this.open)!.hidden = true;
    const sheet = this.sheets.get(id)!;
    this.open = id;
    // The keyboard makes the page smaller. The map and its panels keep their size behind it.
    if (this.typing) this.keep(this.host.clientHeight);
    else this.release();
    sheet.hidden = this.veil.hidden = false;
    sheet.scrollTop = 0;
    sheet.querySelector<HTMLElement>('input:not([type=radio]), button:not([hidden])')?.focus({ preventScroll: true });
    this.changed(id);
  }

  /** False when none was open. */
  close(): boolean {
    if (!this.open) return false;
    const back = this.backs.get(this.open);
    if (back) {
      back();
      return true;
    }
    this.sheets.get(this.open)!.hidden = this.veil.hidden = true;
    this.open = null;
    (document.activeElement as HTMLElement | null)?.blur();
    this.release();
    this.changed(null);
    return true;
  }

  /** The open sheet has fields. */
  private get typing(): boolean {
    return !!this.open && this.sheets.get(this.open)!.classList.contains('typing');
  }

  /** The keyboard takes a moment to go. A real one was never there. */
  private release(): void {
    setTimeout(() => this.typing || this.keep(null), 600);
  }

  private keep(height: number | null): void {
    this.wide = innerWidth;
    this.host.style.height = height ? `${height}px` : '';
  }

  private resized(): void {
    const kept = parseFloat(this.host.style.height);
    // The keyboard has gone, or the device was turned.
    if (kept && (innerWidth !== this.wide || (!this.typing && innerHeight >= kept))) this.keep(null);
  }
}
