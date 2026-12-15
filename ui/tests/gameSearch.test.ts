import { describe, expect, it } from 'vitest';

import { gameLastModified, latest, searchGames, searchHits } from '../src/gameSearch';

const game = (name: string, extra: any = {}): any => ({
  version: 10,
  icon: '',
  name,
  creator: 'me',
  elements: [],
  wals: [],
  isDeleted: false,
  fromPreset: null,
  isStewarded: false,
  isLibraryItem: false,
  isArchived: false,
  playersSlots: [],
  lastChangeAt: 0,
  activityLog: [],
  notificationsConfigOverride: {},
  ...extra,
});

const dna = new Uint8Array([1]);
const hash = (n: number) => new Uint8Array([n]);
const opts = (limit = 10, maxMatchesPerHit = 3) => ({ limit, maxMatchesPerHit });

describe('latest', () => {
  it('ignores undefined, zero and non-finite times', () => {
    expect(latest(undefined, 0, NaN, 5, 3)).toBe(5);
    expect(latest(undefined, 0)).toBeUndefined();
  });
});

describe('gameLastModified', () => {
  it('takes the newest of tip, lastChangeAt, activity log and turn logs', () => {
    expect(gameLastModified(game('a', { lastChangeAt: 10 }), 5)).toBe(10);
    expect(gameLastModified(game('a', { lastChangeAt: 10 }), 20)).toBe(20);
    expect(gameLastModified(game('a', { activityLog: [{ time: 30 }, { time: 25 }] }))).toBe(30);
    expect(
      gameLastModified(
        game('a', { elements: [{ type: 'TurnTracker', turnsLog: [{ playerSlot: 0, time: 40 }] }] }),
      ),
    ).toBe(40);
    expect(gameLastModified(game('a'))).toBeUndefined();
  });
});

describe('searchGames', () => {
  it('returns nothing for an empty filter', () => {
    expect(searchGames([['a', game('Chess', { lastChangeAt: 1 })]], '  ')).toEqual([]);
  });

  it('matches the name ignoring case', () => {
    const found = searchGames(
      [
        ['a', game('Chess Club')],
        ['b', game('Go')],
      ],
      'chess',
    );
    expect(found.map((f) => f.hash)).toEqual(['a']);
  });

  it('leaves out deleted games and keeps archived and library games', () => {
    const found = searchGames(
      [
        ['del', game('Chess', { isDeleted: true })],
        ['arc', game('Chess', { isArchived: true })],
        ['lib', game('Chess', { isLibraryItem: true })],
      ],
      'chess',
    );
    expect(found.map((f) => f.hash).sort()).toEqual(['arc', 'lib']);
  });

  it('skips games without a state', () => {
    expect(searchGames([['a', null as any]], 'x')).toEqual([]);
  });

  it('sorts most recent first, games without a time last in input order', () => {
    const found = searchGames(
      [
        ['none1', game('Chess')],
        ['old', game('Chess', { lastChangeAt: 100 })],
        ['none2', game('Chess')],
        ['new', game('Chess', { lastChangeAt: 50 }), 300],
        ['mid', game('Chess', { activityLog: [{ time: 200 }] })],
      ],
      'chess',
    );
    expect(found.map((f) => f.hash)).toEqual(['new', 'mid', 'old', 'none1', 'none2']);
  });
});

describe('searchHits', () => {
  it('gives one hit per game with WAL, asset info and lastModified, and no matches', () => {
    const hits = searchHits(
      [[hash(7), game('Chess', { lastChangeAt: 1000 })]],
      'che',
      opts(),
      dna,
      'icon',
    );
    expect(hits).toEqual([
      {
        wal: { hrl: [dna, hash(7)] },
        assetInfo: { icon_src: 'icon', name: 'Chess' },
        lastModified: 1000,
      },
    ]);
    expect(hits[0].matches).toBeUndefined();
    expect(hits[0].matchCount).toBeUndefined();
  });

  it('leaves lastModified out when no time is known', () => {
    const [hit] = searchHits([[hash(1), game('Chess')]], 'chess', opts(), dna, 'i');
    expect('lastModified' in hit).toBe(false);
  });

  it('cuts to the limit after sorting', () => {
    const games: any[] = [1, 2, 3, 4].map((n) => [hash(n), game(`Game ${n}`, { lastChangeAt: n })]);
    const hits = searchHits(games, 'game', opts(2), dna, 'i');
    expect(hits.map((h) => h.assetInfo.name)).toEqual(['Game 4', 'Game 3']);
    expect(searchHits(games, 'game', opts(0), dna, 'i')).toEqual([]);
  });

  it('adds no matches whatever maxMatchesPerHit is, since only the name is searched', () => {
    const hits = searchHits([[hash(1), game('Chess')]], 'chess', opts(10, 0), dna, 'i');
    expect(hits).toHaveLength(1);
    expect(hits[0].matches).toBeUndefined();
  });
});
