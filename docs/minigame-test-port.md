# Selected minigames ported from test

Source: `origin/test` at `a7fc751`. Integrated into `main` at `0eacc17` as
targeted changes, without merging the unrelated removals on the test branch.

- **UNO Classic 7–0:** dedicated engine and table from test, including Wild +6
  and ascending +2 / +4 / +6 stacking. Existing Classic sessions continue with
  their saved deck; new matches use the 112-card deck. No Mercy keeps its own
  engine and table. Classic CSS classes use `uc-` to prevent shared-style clashes.
- **Mahjong Riichi:** four players, private hands, legal claims, scoring and
  persisted match history. Unanswered claim timers are restored at server start.
  Uses `@kobalab/majiang-core` 1.4.1; tile font license is included with assets.
- **Rangkai Kata:** four players, private racks, DM word review, scores, exchanges,
  focus/zoom controls and persisted progress. Includes legacy board expansion.

The existing deferred minigame loader is used for all three games. Token/area
placement, player membership checks and removal/reclaim behavior are integrated
with main's existing code. Linked Dua Ruangan sessions, Morse volume, map tiles,
initiative markers, casino, trivia and the older puzzle catalogue are retained.

`Sandi Regu` was intentionally excluded from this port.

## Verification

- Targeted rule, UI projection and network tests for all three games.
- 80 seeded complete Classic matches and a complete automated Riichi East match.
- Four/five-player Socket.IO tests: private hands/racks, invalid actions, DM word
  review, claim expiry, reconnect, save/restart, and coexistence with older games.
- Desktop browser actions: UNO Wild/color/play animation, Mahjong discard,
  Rangkai Kata placement/submission/DM acceptance/score update/focus mode.
- Server and frontend TypeScript checks, production Vite build.

Changes are left on local main for review; no merge commit or push is performed.

## Test results

The targeted six-file suite passed **35/35** tests. The full repository run
passed **508/517** on its initial run. The eight persistent failures were
reproduced from an isolated export of unmodified main (`0eacc17`): four older
tests assume `TMPDIR`, two portal-render tests lack `areaKinds` in their VM,
the Windows map-tile cleanup test hits `EBUSY`, and the tabletop test expects
an older movement cooldown. The ninth failure, paired-scene persistence,
passed when rerun on both current and unmodified main. These unrelated tests
were left intact rather than weakening them to make the port appear green.

Browser verification used an isolated temporary campaign. No console errors
were recorded while opening and acting in the three new tables, then reopening
No Mercy to verify that Classic's styles do not replace its table textures.
