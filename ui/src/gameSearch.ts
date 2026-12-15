import type { SearchHit, SearchOptions } from '@theweave/api';

import type { DnaHash, EntryHash } from '@holochain/client';

import type { GameSpace } from '~/store/types';

// Search over game spaces for Moss. Pure: no conductor, no stores.

/** A game's document hash, its latest state, and the time of its tip commit in milliseconds. */
export type SearchableGame<H> = [hash: H, state: GameSpace, tipTime?: number];

/** The latest of `times`, leaving out the ones that are not usable times. */
export function latest(...times: Array<number | undefined>): number | undefined {
  let newest: number | undefined;
  for (const time of times) {
    if (Number.isFinite(time) && time! > 0 && (newest === undefined || time! > newest))
      newest = time;
  }
  return newest;
}

/**
 * When a game last changed, in milliseconds since the Unix epoch: the latest of the tip commit
 * time, `lastChangeAt`, the activity log and the turn tracker logs. All of them are ms.
 */
export function gameLastModified(state: GameSpace, tipTime?: number): number | undefined {
  const logTimes = (state.activityLog ?? []).map((l) => l?.time);
  const turnTimes = (state.elements ?? []).flatMap((el: any) =>
    el?.type === 'TurnTracker' && Array.isArray(el.turnsLog)
      ? el.turnsLog.map((t: any) => t?.time)
      : [],
  );
  return latest(tipTime, state.lastChangeAt, ...logTimes, ...turnTimes);
}

export type GameSearchResult<H> = {
  hash: H;
  state: GameSpace;
  lastModified: number | undefined;
};

// Games whose name contains `searchFilter`, ignoring case. The name is the only text a user
// writes into a game: pieces are emojis or image URLs and the activity log is generated.
// Deleted games are left out; archived games and library games stay, as the app lists them.
// The most recently changed come first, games without a time last.
export function searchGames<H>(
  games: Iterable<SearchableGame<H>>,
  searchFilter: string,
): Array<GameSearchResult<H>> {
  const lower = searchFilter.trim().toLowerCase();
  if (!lower) return [];
  const found: Array<GameSearchResult<H> & { order: number }> = [];
  for (const [hash, state, tipTime] of games) {
    if (!state || state.isDeleted) continue;
    if (!(state.name ?? '').toLowerCase().includes(lower)) continue;
    found.push({
      hash,
      state,
      lastModified: gameLastModified(state, tipTime),
      order: found.length,
    });
  }
  return found
    .sort(
      (a, b) => (b.lastModified ?? -Infinity) - (a.lastModified ?? -Infinity) || a.order - b.order,
    )
    .map(({ hash, state, lastModified }) => ({ hash, state, lastModified }));
}

// The matching games as Moss search hits, one per game, cut to `options.limit` after sorting.
// Matches are only ever in the name, so hits carry no `matches`. The WAL has no context.
export function searchHits(
  games: Iterable<SearchableGame<EntryHash>>,
  searchFilter: string,
  options: SearchOptions,
  dnaHash: DnaHash,
  iconSrc: string,
): Array<SearchHit> {
  return searchGames(games, searchFilter)
    .slice(0, Math.max(0, options.limit))
    .map(({ hash, state, lastModified }) => {
      const hit: SearchHit = {
        wal: { hrl: [dnaHash, hash] },
        assetInfo: { icon_src: iconSrc, name: state.name },
      };
      if (lastModified !== undefined) hit.lastModified = lastModified;
      return hit;
    });
}
