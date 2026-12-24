import { Downloads } from '../data/retry';

const screen = document.getElementById('loading')!;
const line = screen.querySelector('span')!;
const usual = line.textContent;

/** The downloads that the start screen waits for. It says whether they get through. */
export const downloads = new Downloads((failing) => (line.textContent = failing ? 'No connection, trying again' : usual));

export function closeLoading(): void {
  screen.classList.add('done');
}
