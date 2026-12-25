import { formatMinute } from './ui/timeline';

const MOST = 5;
const errors: string[] = [];

/** @param text is cut short, and loses all its decimal numbers: they could be a position */
export function noteError(text: string, ms = Date.now()): void {
  errors.push(`${formatMinute(ms)} ${text.slice(0, 300).replace(/-?\d+(°\d+)?\.\d+/g, '#')}`);
  errors.splice(0, errors.length - MOST);
}

/** The last ones since the start, for the problem report. */
export const lastErrors = (): readonly string[] => errors;

export function watchErrors(): void {
  addEventListener('error', ({ message, filename, lineno, colno }) => noteError(`${message} at ${filename.split('/').pop()}:${lineno}:${colno}`));
  addEventListener('unhandledrejection', ({ reason }) => noteError(String(reason?.stack ?? reason)));
}
