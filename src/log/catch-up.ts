import type { PositionSource } from '../native/position';
import type { Book, Port, Route } from './book';

/** The ships on which the owner has worked, as the settings have them. */
export interface Ships {
  /** They have worked on the present one since then. */
  joined: number;
  former: { from: number; until: number }[];
  route: Route | null;
}

/** Between two ships there is no present one. */
export const onBoard = ({ joined, former }: Omit<Ships, 'route'>): boolean => !former.some(({ from }) => from === joined);

/** Writes what is new in the track into the book: the way of the present ship, and of those that the owner has left since the last time. */
export async function catchUp(book: Book, track: PositionSource['track'], near: Port, ships: Ships): Promise<void> {
  for (const { from, until } of ships.former) {
    const since = book.missing(from);
    if (since !== null) book.close(from, await track(since, until), near);
  }
  if (!onBoard(ships)) return;
  const news = await track(book.missing(ships.joined) ?? ships.joined);
  book.write(ships.joined, news, near, ships.route);
}
