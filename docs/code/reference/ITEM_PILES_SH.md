---
doc-type: reference
status: current
tags:
  - sh-code-doc/reference
  - sh-code-doc/status/current
---

# Item Piles SH

`item-piles-sh` is an internal SpaceHolder subsystem that handles item drops on canvas.

## Why it exists

- SpaceHolder does not rely on external `item-piles` module anymore for core canvas drop.
- The subsystem provides a focused in-system implementation for:
  - drop item to empty canvas position -> create pile token + actor
  - drop item on existing pile token -> merge quantity into pile
  - non-GM player drops -> routed to GM through system socket
  - transfer operations between character inventory and loot containers (`transferItem`, `transferAll`, `splitItem`)

## Location

- Runtime entry: `module/helpers/item-piles-sh/index.mjs`
- Public API: `module/helpers/item-piles-sh/api.mjs`
- Internal drop logic: `module/helpers/item-piles-sh/private-api.mjs`
- Stack merge identity hash: `module/helpers/item-piles-sh/stack-fingerprint.mjs`
- GM execution/socket adapter: `module/helpers/item-piles-sh/socket-adapter.mjs`
- Optional wrapper adapter: `module/helpers/item-piles-sh/wrapper-adapter.mjs`
- Who takes the loot and the texts of refusals: `module/helpers/item-piles-sh/loot-partner.mjs`

## Lifecycle

`spaceholder` calls:

- `registerItemPilesShSettings()` during `init`
- `initializeItemPilesSh()` during `ready`

## Flags and data model

- Pile marker flag:
  - `flags.spaceholder.itemPilesSh.isPile = true` — set on the pile **token** (`_createPileTokenAsGm`, and `prototypeToken` of the template actor); an actor flag also counts. `isPileLootActor(actor)` checks both (`hasPileFlag`), because a pile's actor is the synthetic actor of that token.
- Per-item stack cache (pile `loot` actors only):
  - `flags.spaceholder.itemPilesSh.stackFingerprint` — hex string; maintained by `preCreateItem` / `preUpdateItem` hooks when the parent actor is a pile (`type === loot` and `isPile`).
- A pile is represented as:
  - Actor (`loot` by default)
  - Token on current scene linked by `actorId`
  - Embedded item documents with `system.quantity`

## Stack identity

When an item is dropped or transferred into a pile, the subsystem looks for an existing embedded item with the **same stack fingerprint** and, if found, increases `system.quantity` instead of creating a new item.

- **Fingerprint input** (canonical JSON + FNV-1a 32-bit hex): `type`, `name`, `img`, `system` with `quantity`, `held`, and `equipped` removed, sorted `effects`, and `flags` with `flags.spaceholder.itemPilesSh` removed entirely (so `droppedAt` and the cache field do not affect identity). `flags.core.sourceId` is also omitted so compendium linkage does not force incorrect merges.
- **Lazy match**: if an older pile item has no `stackFingerprint` flag yet, the fingerprint is computed from `item.toObject(false)` on demand when searching (no automatic DB write until the next update hook runs).
- **New creates** from `item-piles-sh` set `stackFingerprint` on the create payload before `preCreateItem`; the hook skips recomputation when the field is already present so the hash stays aligned with the merge logic.
- **Updates** (`preUpdateItem`) recompute the hash of a pile item and refresh the cached value when the identity changed (rename, system edit); quantity changes leave it alone. A stack stored with the never-merge suffix (`|fresh:<id>`, `STACK_FRESH_MARK`: a container moved together with its contents) keeps that suffix.
- Test: `node module/helpers/item-piles-sh/stack-fingerprint.test.mjs`.

## Settings

- `spaceholder.itemPilesShEnabled` (world, boolean)
- `spaceholder.itemPilesShDebug` (world, boolean)

## Public API

Available at `game.spaceholder.itemPilesSh.api`:

- `createItemPile({ sceneId, x, y, items })`
- `dropData({ dropData, sceneId })`
- `transferItem({ fromItemUuid, toActorUuid, quantity, sourceTokenUuid?, pileTokenUuid? })`
- `transferAll({ fromActorUuid, toActorUuid })`
- `splitItem({ fromItemUuid, toActorUuid, quantity })`
- `openPile({ actorUuid, sourceTokenUuid?, pileTokenUuid? })`

## Container rules

- `loot` actor supports settings in `system`:
  - `isContainer`, `isLocked`, `keyId`, `visibilityMode`, `interactionDistance`, `autoLoot`
- Access checks happen on GM side:
  - ownership/faction/public visibility
  - lock/key validation
  - optional interaction distance check (token to pile token)
    from the container to the token of the player; the GM is exempt (`_assertWithinReach`)
- `deleteWhenEmpty` (`system`, only meaningful on an unlinked token's actor — checkbox on the loot sheet when it is a token): when the last item leaves the pile (taken, split off, deleted) the active GM deletes the pile token (`_registerEmptyPileCleanupHook`). Piles created by dropping items get it on; the shared template actor and linked chests have no token of their own and are never deleted. Test: `node module/helpers/item-piles-sh/empty-pile-cleanup.test.mjs`.
- Auto-generated loot actors:
  - use one shared template actor `Generic Item Pile` in hidden Actor folder `SH Hidden`
  - pile instances are created as unlinked (`actorLink: false`) tokens of that template
  - each pile token keeps its own inventory via token actor delta (no new Actor per drop)

## Who executes a request, and who takes the loot

- Only the **active GM** executes a request from the socket (`game.users.activeGM.isSelf`); with several GMs online each of them used to create a pile. Without a GM the request is refused at once (`no active GM`).
- The taker is the character token selected last (`installLootPartnerTracking`, `chooseLootPartner`): a double click on the pile selects the pile itself, so the current selection says nothing about the taker.
- A refusal reaches the player as a translated notification: `lootErrorText(error, fallback)`, keys `SPACEHOLDER.ItemPilesSh.Errors.*`.
- Test: `node module/helpers/item-piles-sh/loot-partner.test.mjs`.

## Notes

- This subsystem intentionally prioritizes reliable canvas drop flow.
- If legacy/alternative drop handlers conflict, `item-piles-sh` should remain the primary `dropCanvasData` item handler.
