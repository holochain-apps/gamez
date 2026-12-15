import {
  alwaysSubscribed,
  asyncDerived,
  type AsyncReadable,
  get,
  joinAsync,
  pipe,
  toPromise,
} from '@holochain-open-dev/stores';
import type { EntryRecord } from '@holochain-open-dev/utils';
import { type Commit, SynClient, SynStore, WorkspaceStore } from '@holochain-syn/core';
import {
  type AppClient,
  encodeHashToBase64,
  type EntryHash,
  LazyHoloHashMap,
} from '@holochain/client';

import type SimplerSyn from '~/center/lib/SimplerSyn';
import { ROOT_TAG, type SynDoc } from '~/center/lib/SimplerSyn';
import type { GameSpace } from '~/store/types';

import type { SearchableGame } from './gameSearch';

// Where Moss search reads the games from.

const ZOME_NAME = 'syn';

export interface GameSource {
  allGames(): Promise<Array<SearchableGame<EntryHash>>>;
}

/** The time of a tip commit in milliseconds. EntryRecord converts it from microseconds. */
function tipTime(tip: EntryRecord<Commit> | undefined): number | undefined {
  return tip?.action?.header?.timestamp;
}

function createSource(synStore: SynStore, loadedDocs: () => Record<string, SynDoc>): GameSource {
  const hashes = alwaysSubscribed(
    asyncDerived(synStore.documentsByTag.get(ROOT_TAG), (docs) => Array.from(docs.keys())),
  );
  const states = new LazyHoloHashMap<
    EntryHash,
    AsyncReadable<[GameSpace, EntryRecord<Commit> | undefined]>
  >((documentHash) => {
    const docStore = synStore.documents.get(documentHash);
    return alwaysSubscribed(
      pipe(docStore.allWorkspaces, (workspaces) => {
        const workspace = new WorkspaceStore<GameSpace, unknown>(
          docStore,
          Array.from(workspaces.keys())[0],
        );
        return joinAsync([workspace.latestState, workspace.tip]);
      }),
    );
  });

  return {
    async allGames() {
      const docs = loadedDocs();
      const games = await Promise.all(
        (await toPromise(hashes)).map(async (hash) => {
          try {
            // A game the window has loaded: its session may hold changes not yet committed.
            const synDoc = docs[encodeHashToBase64(hash)];
            const [state, tip] = synDoc
              ? await synDoc.searchState()
              : await toPromise(states.get(hash));
            return [hash, state, tipTime(tip)] as SearchableGame<EntryHash>;
          } catch (e) {
            console.warn('Could not load a game for search', e);
            return undefined;
          }
        }),
      );
      return games.filter((g) => g && g[1]);
    },
  };
}

/** The SimplerSyn of the app in this window, if one runs, so search reuses what it loaded. */
let mainSyn: SimplerSyn | undefined;
let mainSource: GameSource | undefined;

export function setMainSyn(simplerSyn: SimplerSyn) {
  mainSyn = simplerSyn;
  mainSource = undefined;
}

const ownSources = new WeakMap<AppClient, Map<string, GameSource>>();

/** The game source for `roleName`: the app's own when it runs in this window. */
export function gameSource(appletClient: AppClient, roleName: string): GameSource {
  if (mainSyn) {
    const syn = mainSyn;
    if (!mainSource) mainSource = createSource(syn.synStore, () => get(syn.docs));
    return mainSource;
  }
  let byRole = ownSources.get(appletClient);
  if (!byRole) {
    byRole = new Map();
    ownSources.set(appletClient, byRole);
  }
  let source = byRole.get(roleName);
  if (!source) {
    source = createSource(
      new SynStore(new SynClient(appletClient, roleName, ZOME_NAME), true),
      () => ({}),
    );
    byRole.set(roleName, source);
  }
  return source;
}
