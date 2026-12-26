---
doc-type: reference
status: current
tags:
  - sh-code-doc/reference
  - sh-code-doc/status/current
---

# Combat System V1

This document describes the implemented V1 combat architecture for SpaceHolder.

## Goals

- Apply combat events to runtime state (flags on the `Combat` document) as they occur.
- Use a hybrid multi-writer model: initiator produces an event, GM applies it authoritatively (for non-GM clients through the GM actions, [[GM_ACTIONS]]).
- Support popcorn initiative with side alternation and GM override.
- Track AP as `floor(√(AGI × INT))` with action-table spend per start (three starts per round; see `DERIVED_STATS.md`).
- Track movement from Foundry v13 core movement history.
- Support undo scaffolding via event effects/inverse metadata.

## Main module

- `module/helpers/combat/combat-session-manager.mjs`

This manager owns:

- combat lifecycle hooks (`combatStart`, `updateCombat`, `deleteCombat`)
- client→GM requests (`registerGmActions`, `_requestGm`: GM actions of types `combat.*`, refused when no GM is online)
- persistent outbox on clients (`localStorage`) for the events that happened while no GM was online
- runtime state and action tables in `Combat.flags.spaceholder.*` (no separate world-folder combat journal)
- tracker panel UI and row controls (change side, undo, forced move)

Combat events are not written to world data files; only `Combat` flags and the client outbox apply.

## Event schema (v1)

```json
{
  "schema": 1,
  "eventId": "abc123",
  "combatId": "k8dE...",
  "type": "move",
  "meta": {
    "createdAt": "2026-03-18T10:31:00.000Z",
    "byUserId": "userId"
  },
  "actor": { "id": "actorId", "uuid": "Actor.x" },
  "combatant": { "id": "combatantId", "tokenUuid": "Scene.x.Token.y" },
  "context": { "round": 2, "side": "disp:friendly" },
  "data": { "baseApCost": 20, "apCost": 15, "movementId": "m1" },
  "effects": [],
  "inverse": []
}
```

## Side resolution order

1. `Combatant.flags.spaceholder.combatSide`
2. `Actor.system.gFaction`
3. `Token.disposition` -> `disp:friendly|neutral|hostile|secret`

## Side order in the tracker and turn queue

Popcorn / side alternation uses a **fixed order of `sideId` values**, independent of encounter list order or `Object.keys` iteration:

1. `disp:friendly`
2. `disp:neutral`
3. `disp:hostile`
4. `disp:secret`
5. All other sides (faction ids, custom strings) **sorted alphabetically** (case-insensitive `localeCompare`).

When advancing the active side (`endTurn`), the next side is the next entry in this sorted ring that still has **at least one combatant** with `startedTurns < turnStarts` for the current round. Sides with no remaining “starts” are skipped. After a **round boundary** (`Combat.round` changes), `currentSide` is reset to the **first** side in that order that still has remaining starts (after counters are cleared, that is typically the first side that has any combatant).

Combat tracker **folder headers** are rendered in this same order.

## Turn pick (official turn vs spending AP)

Spending AP on actions or movement **does not** start an official turn anymore. The runtime flag `flags.spaceholder.combatState.activeTurn` is advanced only when a turn is **picked**:

- After `endTurn` (or round flush), if the new `currentSide` has **at least one** combatant with remaining starts, `combatState.turnPick` is set to `{ active: true, sideId, eligibleCombatantIds }` — including when there is only one eligible combatant (player still confirms via pick / overlay).
- **GM** may pick any eligible combatant on the active side. **Players** may pick only a combatant whose token they **own** (`OWNER`). Requests go through the GM actions (`combat.pickTurn`); the GM applies the result.
- **Token overlay** (`module/helpers/combat/turn-pick-overlay.mjs`): on the **viewed scene only**, eligible tokens get a thin rotating segmented ring with a black rim and round ends: one segment per start of the round (`maxStarts`), the ones left in the colour of the side and the spent ones grey and nearly transparent (`turn-pick-ring.mjs` has the look, see `TOKEN_LOOK.md`); the ring lies under the token's effect strip and name. Hovering the ring (when the user may pick) brightens it; click triggers `pickTurn` when allowed.

Off-turn actions are still logged into the action table under `turnStartIndex: 0` for that round (`data.offTurn: true` on the stored row payload) until an official pick increments `startedTurns` for that combatant.

## AP rules

- `maxAP = floor(√(AGI × INT))` (100 for an average character; `getMaxApFromAbilities`)
- the pool is the stored `system.actionPoints.value`; every spend goes through the transaction ledger (`spendAp`, rules in `helpers/actions/ap-pool.mjs`)
- **in combat the pool is a hard limit**: an action that costs more AP than is left is refused with a warning (`SPACEHOLDER.ActionsSystem.Errors.NotEnoughAP`), nothing is charged and nothing happens. A weapon attack is checked as a whole before the first step (preparation + first shot); a burst / auto series stops at the first shot the pool cannot pay. The only exception is movement: the token has already moved, so it takes what is left (`AP_SHORTAGE.CLAMP`). «In combat» means the actor is a combatant of the started combat (`isActorInActiveCombat`)
- **out of combat nothing is limited** and the same number is a counter of AP **spent since the last combat**: the stored value runs below zero, the HUD / sheet show `max − value` (`describeApCounter`) split into actions and movement: a completed move out of combat goes through `spendAp` like an action and its part is kept in `system.actionPoints.moved` (HUD `30 + 10`, sheet «Действие: 30 Движение: 10»). AP do not move personal time
- the pool is refilled at every official turn start (`refreshApPool`) and at the edges of a combat (`resetApPool`): when it starts or a fighter joins it (what was spent out of combat is a counter, not a debt to bring into the fight — a reaction before the first own turn has the whole pool) and when it is deleted (the counter starts again from zero spent)
- going below zero in combat with a GM's consent or by a character trait is not done yet (card «Механика овердрафта»)
- coordination adjustment (action speed):
  - for positive base cost: `max(1, round(baseCost / m))`, `m = 2·COR / (COR + 100)`
  - what is done with a weapon is also multiplied by the skill factor (`SKILLS.md`); following shots of a series are not adjusted at all
  - negative base costs stay negative
  - movement is not adjusted: its cost is distance × `system.speed`
- every official turn start refills the pool; a round has three starts per character (`params.turnStarts`), so a round is ≈ 30 s of personal time

### Round advance (GM)

Automatic increment of `Combat.round` **after each `move` / `action` in the table** was removed: with popcorn initiative, “everyone has `startedTurns >= turnStarts`” can become true as soon as each unit has acted once in the round, which is not the same as “round over.”

**Logical round** for AP tables, UI badges, and `round.start` events is stored in `flags.spaceholder.combatState.round`. SpaceHolder **does not** increment core `Combat.round` when the round boundary is reached (so Foundry does not reset token movement history on a core round bump). The boundary still runs `CombatSessionManager._flushRoundBoundary` from `endTurn`, which bumps `combatState.round`, resets `startedTurnsByCombatant` / turn pick state, and may call `combat.update({ turn: 0 })` without changing `round`. Core previous/next **round** controls in the tracker are hidden; use SpaceHolder flow only.

Resetting a token’s drawn path remains a **core** concern (e.g. `TokenDocument#revertRecordedMovement` / clearing history), not tied to `Combat.round`.

## Movement

- Hook source: `updateToken` and `TokenDocument.movement` (`recorded && completed`)
- Movement entry is automatically logged in combat.
- Movement can be marked as forced (`move.forced`) -> AP cost becomes zero.

## Undo

Current V1 behavior:

- Undo command emits `action.undo` marker.
- For movement, best-effort token rollback to stored `from` position when available.
- Runtime action table marks target entry as ignored.

This is the baseline scaffolding for future full inverse handlers.
