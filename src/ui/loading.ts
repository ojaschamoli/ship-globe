const screen = document.getElementById('loading')!;
const line = screen.querySelector('span')!;
const usual = line.textContent;

/** Says on the start screen whether the downloads get through. */
export function tellConnection(failing: boolean): void {
  line.textContent = failing ? 'No connection, trying again' : usual;
}

export function closeLoading(): void {
  screen.classList.add('done');
}
