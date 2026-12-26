/** Hands out what costs least first. */
export class Heap {
  /** What the last one handed out costs. */
  cost = 0;
  private costs = new Float64Array(1024);
  private items = new Int32Array(1024);
  private size = 0;

  add(cost: number, item: number): void {
    if (this.size === this.items.length) {
      const [costs, items] = [new Float64Array(this.size * 2), new Int32Array(this.size * 2)];
      costs.set(this.costs);
      items.set(this.items);
      [this.costs, this.items] = [costs, items];
    }
    const { costs, items } = this;
    let at = this.size++;
    while (at) {
      const above = (at - 1) >> 1;
      if (costs[above] <= cost) break;
      costs[at] = costs[above];
      items[at] = items[above];
      at = above;
    }
    costs[at] = cost;
    items[at] = item;
  }

  /** The cheapest one, or -1 when nothing is left. */
  take(): number {
    if (!this.size) return -1;
    const { costs, items } = this;
    const item = items[0];
    this.cost = costs[0];
    const last = --this.size;
    const cost = costs[last];
    let at = 0;
    for (;;) {
      let below = 2 * at + 1;
      if (below >= last) break;
      if (below + 1 < last && costs[below + 1] < costs[below]) below++;
      if (cost <= costs[below]) break;
      costs[at] = costs[below];
      items[at] = items[below];
      at = below;
    }
    costs[at] = cost;
    items[at] = items[last];
    return item;
  }
}
