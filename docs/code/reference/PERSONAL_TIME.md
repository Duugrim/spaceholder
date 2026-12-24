---
doc-type: reference
status: current
tags:
  - sh-code-doc/reference
  - sh-code-doc/status/current
---

# Personal Time

Per-actor clock in **seconds**. AP do not drive it any more (the concept is dropped, see `[[B Общее время]]`): the clock and what hangs on it stay, to be moved by a global tick. Today only the GM's Skip Time moves it. Not a calendar; Timeline V2 is unrelated.

## Formula

`apToSeconds` / `secondsToAp` convert: full AP pool ≈ `REFERENCE_TURN_SECONDS` (10) of personal time. Nothing in the system calls them on a spend:

```text
seconds = spentAp * 10 / maxAp
```

Examples: max 70 → 7 AP ≈ 1 s; max 130 → 13 AP ≈ 1 s. If `maxAp === 0`, no tick.

Every turn start refills the pool and a character has three starts per round, so a round is ≈ 30 s of personal time (see `DERIVED_STATS.md`).

## When it advances

| Source | Delta | AP pool |
|--------|-------|---------|
| GM Skip Time (token controls) | absolute seconds / minutes | unchanged |

Only the affected actor’s clock moves.

## Storage and hook

- Flag: `flags.spaceholder.personalTime.totalSeconds` (cumulative)
- Hook: `spaceholder.personalTimeAdvanced(actor, { seconds, total, previous, source })`

## API

`module/helpers/actions/personal-time.mjs`, also on `game.spaceholder`:

- `apToSeconds`, `secondsToAp`, `advancePersonalTime`, `getPersonalTimeTotal`
- `openSkipPersonalTimeDialog`, `REFERENCE_TURN_SECONDS`

## Not linked (yet)

Global `AP_PER_SECOND = 10` (weapon RPM / aiming delay) and `CONFIG.SPACEHOLDER.movementApTimeSlice` stay as design abstractions. Owner decision 2026-12-24: 10 AP is one second for everyone, they will not be aligned with per-actor time.
