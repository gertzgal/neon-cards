# Neon Cards: decisions

Append-only log. Every PR adds the decisions it made, dated, with who made the call.

## Setup
- pstack budget stays medium (high reasoning). Every role uses inherit-parent. Confirmed by Gal on 2026-10-11.

## 1. Look and feel (in progress)
- Art direction is chunky pixel art with a mild CRT glow (light scanlines) and a soft card wobble, close to Balatro. Gal picked this on 2026-10-11.
- Palette is a dark neon casino: near-black table with hot pink and cyan glow. Gal picked this over classic green felt on 2026-10-11.
- Cards have dark faces with neon-outlined pips and ranks. Gal picked this over cream faces on 2026-10-11. Note that ranks must stay large and high-contrast so they read on a phone.
- Game feel is juicy but tight: snappy deals with a flip squash, a small screen shake on a bust, and a big payout number pop with a chip burst on blackjack. Big effects are saved for blackjacks and big wins. Gal picked this on 2026-10-11.
- Audio is a lo-fi synthwave background loop with crunchy chiptune sound effects (card snaps, chip clinks, a rising arpeggio on blackjack). There's a mute button with separate music and effects toggles. Gal picked this on 2026-10-11.
- Layout is two dedicated layouts with equal priority: phone portrait and desktop wide. Gal picked this on 2026-10-11, accepting roughly double the layout work.
- Chips are chunky pixel coins with neon rims, one color per value (5, 25, 100, 500). I chose this since it follows from the art and palette picks.
- The full brief is in look-and-feel-brief.md. Gal approved it on 2026-10-11 and asked for two throwaway table sketches.

## Standing rules
- Every cloud agent must run Opus 5.5 at medium effort (Gal, 2026-10-11).
- 2026-10-11: Gal rejected both of my sketches (the desktop versions were cluttered with panels and extra text) and drafted a minimal mock, saved at refs/gal-minimal-mock.png. It's now the visual reference. It has just the bankroll at the top left, sound and settings icons, a dealer tray, the pot, the player hand with a total badge, and the buttons on a pink felt arc, with swirling pink and cyan pixel noise at the edges. Desktop is the same composition with more breathing room.
- 2026-10-11: Gal adopted their minimal mock with my fixes: a dimmed face-down card back, slow or static edge swirl on phones, buttons kept fully tappable where the cards overlap the arc, and a betting step plus result moments still to design. This replaces the earlier "two separate layouts" decision with ONE layout that scales from phone to desktop.
- Version one leaves out insurance and surrender (I proposed this; Gal hasn't objected). Actions are Hit, Stand, Double, and Split.
- Next step is a live clickable throwaway prototype of betting, deal, bust, and blackjack, built from the mock.
- 2026-10-11: Live prototype 2 is done at prototype2/index.html, with screenshots in prototype2/shots/. It's playable and its bankroll math checked out. Known weak spots: the empty dealer tray during betting, the blackjack burst covering the tray, a small desktop HUD, and chip colors (the brief says one color per value: 5 cyan, 25 pink, 100 violet, 500 gold).

## 1. Look and feel: LOCKED (Gal, 2026-10-11, "look and feel is perfect")

## 2 + 3. Tech and agent stack (Gal, 2026-10-11)
- Gal asked for a card-game PLATFORM (plugins, theming, a shared UX across games), with Blackjack as game one, Flip 7 and others later, and CPU players later.
- The backend is Hono on Cloudflare Workers with D1 (SQLite) through Drizzle. Gal asked for whatever DB Workers work best with that's easy for agents to self-verify; local D1 through wrangler dev covers that.
- The frontend is Vite + React with DOM-animated cards plus a canvas only for the CRT and swirl. I chose this so Playwright can verify the UI through the DOM.
- The repo is a new private GitHub repo. Work runs as multiple Cursor Projects on full autopilot: agents merge their own PRs after green CI, with no human in the loop. Gal's only stop condition is failing to create the private repo.
- Full contract is in architecture.md, and the plan is in plan.md.

## 4. Flip 7 readiness (Gal, 2026-10-11)
- Gal added Flip 7 to the morning Definition of Done: single player against 1 to 3 CPU opponents with selectable difficulty (Easy, Medium, Hard), multiplayer later. No Flip 7 rules get built tonight; the platform must be ready for them. Recorded as contract sections in architecture.md (Multi-seat turn order, CPU seats, Game settings, Card faces, Table primitives) and as DoD items in plan.md.
- Contract conflicts found and resolved the simple way (Platform agent, 2026-10-11):
  - The contract had no notion of whose turn it is. Added `toAct(state)` and `seatsFor(config)` to `GameDefinition`; turn order is the seat order, and only `human`/`cpu` seats are ever to act. The blackjack dealer stays a `house` seat played inside `apply()`.
  - `Policy` existed but nothing ran it. CPU seats run on the server after each human action; their actions are logged like human actions, so replay never re-runs a policy. A separate CPU RNG stream (seed + seq) keeps the deck order independent of CPU choices.
  - "The UI never diffs state" plus "CPU turns animate" means the server must say who acted. Each CPU action comes back as a `{type: 'turn', seat}` event followed by its normal events, all in one response; the UI paces them (about 500 ms thinking beat, tap to skip), like Balatro scoring a hand step by step.
  - The plugin bundled React with the rules, but the Worker must run rules and policies. Each game package now has a pure `/rules` entrypoint plus the React plugin entrypoint, and there are two one-line registries (web and worker).
  - Settlement deltas and the wallet assumed chips. Flip 7 is score-based, so `meta.economy` is `'chips' | 'score'` and only chip games touch the wallet. Flip 7 vs CPU does not wager chips in v1.
  - Phases assumed betting. Games without betting start in `'playing'`.
  - Config came from the client unvalidated. Added `parseConfig(input)` at the API boundary (400 on invalid). Settings shown to the player are declared as choice lists in `meta.settings` and remembered per game in localStorage.
  - The multi-seat proof uses a tiny test-only game instead of Flip 7 rules, so the Engine and Worker PRs can prove turn order and the CPU loop without building Flip 7.

## 5. Foundation (Platform agent, 2026-10-11)
- Migrations live in `apps/worker/migrations` (architecture.md said `apps/api/migrations`, which contradicted its own layout). Fixed the contract.
- `@cloudflare/vitest-pool-workers` is deprecated and renamed to `@cloudflare/vitest-plugin`; the API tests use the new name.
- TypeScript is pinned to 6.0 (typescript-eslint does not support 7 yet) and Vitest to 4.1 (required by the Workers Vitest plugin).
- Workspace packages are consumed as TypeScript source (`exports` points at `src/index.ts`); there is no per-package build step. Vite and Wrangler bundle them.
- Game packages are named `@neon-cards/game-<id>` (for example `@neon-cards/game-blackjack`), with `@neon-cards/game-<id>/rules` as the pure entrypoint.
- The Foundation migration only creates a `meta` table that `/api/health` reads. The Worker API PR owns the real schema (and Drizzle).
- `packages/engine` exports the contract types as type declarations only, so the Blackjack project can build against them now. The Engine PR adds the runtime code.
- Deploy is a documented one-command step (`pnpm run deploy`). Agents can't read repo secrets, so there's no automatic deploy workflow yet.
- Merge mechanism: Platform agents have git push but no GitHub merge API (the GitHub MCP server was down and the `gh` CLI is read-only). PRs land by fast-forwarding `main` to the exact head that CI tested (`git push origin HEAD:main`), which keeps "never merge red" exact and makes GitHub mark the PR merged. Squash-merge is used whenever a merge tool is available. Steps are in AGENTS.md.

## 6. Blackjack rules (Blackjack agent, 2026-10-11)
- The round is a three-phase state machine: `betting` → `playing` → `settling`. The `bet` action places the wager and deals in one step; the next `bet` from `settling` starts the next round, so a round enters `settling` exactly once.
- `toAct` is always the player. In blackjack the player can act in every phase (bet, refill, or play the hand), so `settling` is not a "nobody can act" phase here. The dealer is the `house` seat `dealer`, played inside `apply()`.
- The seat's chip stack lives in game state (`config.bankroll` seeds it; the server should pass the wallet balance). Bets, doubles, and splits debit it immediately; settlement credits the payout. `settle()` returns the round's net, so wallet += delta keeps the wallet equal to the stack after every round.
- Refill is a game action, legal only when the stack is below the 5 minimum bet. It restores the stack to 1,250 and emits a `refill` event with the amount, which the server ledgers. It also returns the phase to `betting`. Keeping it inside the rules keeps replay pure.
- Blackjack pays 3:2 rounded down to whole chips ($5 pays $7, $25 pays $37). Chips are 5/25/100/500, so the economy stays integer.
- Any two ten-value cards can split (K+10), one split only, split aces get one card each and can't be hit, 21 after a split pays 1:1, and double after split is allowed. Splitting deals the second card to both hands at once, which reads better on screen and doesn't change the odds.
- A hand that reaches 21 stands automatically.
- The dealer peeks under an ace or a ten-value card. On a dealer blackjack the round ends at once and only the original bet is lost (no doubles or splits have happened yet).
- `legalActions` returns one suggested `bet` (the last bet, capped by the stack); `apply` validates the actual amount (whole number, at least 5, a multiple of 5, at most the stack) and throws `IllegalActionError` otherwise.
- Hidden information: the hole card appears as `{id: 'hole', face: null}` in both `view()` and the `deal` event, so its real card id never reaches the client before the `reveal` event. The view exposes only the shoe's size and remaining count.
- `config.rig` takes a named rig (the prototype's names plus `splitaces`, `bjpush`, `dealerbust`, `soft17`) or a literal card list such as `"AH,9C,KS,7D"`. It restacks the shoe at the start of every round, pulling those exact cards out of the shoe so card ids stay unique.
- Blackjack uses the engine's `buildShoe`, `standard52`, `createRng`, `IllegalActionError`, and `ConfigError` (bad config, including an unknown rig card, is a 400). A mid-session reshuffle uses the id prefix `standard52.r<round>`, so new card ids never repeat ones the table has already animated.
- `rules.meta`: title "Blackjack", economy `chips`, minBet 5, no settings.

## Worker API (Platform agent, 2026-10-11)
- The D1 schema is hand-written SQL in `apps/worker/migrations` (wrangler applies it, tests apply it), with a Drizzle mirror in `apps/worker/src/db/schema.ts` used for every query. No drizzle-kit: its generated file names and `meta/` journal don't match the `NNNN_name.sql` convention, and one hand-kept mirror is simpler to review.
- Timestamps are Unix epoch milliseconds (`INTEGER`).
- `actions` gains a nullable `response_json` column holding the stored response of each human action, so a retried `seq` returns it byte-for-byte without re-running anything. Contract updated.
- "Broke" means a balance below 5, the smallest chip, because a player with 1 to 4 chips can't place any bet. Contract updated.
- A new player starts with a `wallet_ledger` row `(+1250, 'start')`, so the ledger always sums to the balance.
- The identity cookie is `nc_player` (httpOnly, SameSite=Lax, one year, `Secure` only over https so local http dev works). A cookie naming an unknown player (for example after a local D1 wipe) is replaced with a new player.
- The `meta` schema marker stays `foundation`, so the shell's health line and the smoke e2e don't churn with every migration.

## Engine contract (Engine agent, 2026-10-11)
- `meta` (title, description, economy, minBet, settings) moves from the React `GamePlugin` to the pure `GameRules`. The Worker registry only sees `GameRules` and must know `economy` to decide whether to touch the wallet. `GamePlugin` keeps `rules`, `Table`, `faceRenderer`, and `juice`, and lives in packages/ui because it needs React types.
- `apply()` is the authority on legality and throws the engine's `IllegalActionError` (400). `legalActions()` is a menu with a representative value for parameterized actions (Blackjack's bet amount), so "validate against legalActions" by equality could never accept a custom bet. The engine checks `toAct` first and throws `NotYourTurnError` (409).
- Face-down cards are `CardView<Face> = Card<Face | null>` with `face: null`, the convention the Blackjack branch already uses. Card ids never encode the face (they are shoe positions), so a hidden card can keep its real id and flip in place. Blackjack's placeholder `hole` id is also fine.
- Events are public and never leak hidden information; private information reaches a seat only through `view()`. Per-seat event redaction is deferred to real-time multiplayer, where poker hole cards will need it.
- `toAct` may return a seat during `'settling'` so it can start the next round (Blackjack's next bet). A round ends when an action moves the phase into `'settling'`, or into `'over'` from any other phase; the engine calls `settle()` exactly then and reports it in `Step.rounds`.
- The CPU loop does not stop at the end of a round. It runs until no CPU seat is to act, so a CPU that ends a round can never deadlock the session. Every finished round in the step is reported, in order.
- The engine owns the session loop (`startMatch`, `act`, `replay` over a JSON `Match`), not the Worker. Turn order, `turn` events, the CPU RNG stream, and settlement then work the same for every game and are proven once in engine tests.
- RNG is sfc32 seeded from a string. The deck RNG is one stream per session whose `state()` is persisted in the `Match`; `cpuRng(seed, seq)` is `createRng(`${seed}:cpu:${seq}`)` with `seq` the CPU action's log index.
- Config, State, Action, View, and events must be plain JSON, since D1 stores them and HTTP carries them.
- The test-only "high card" game ships from `@neon-cards/engine/testing` so Worker tests can register it.
- `parseSettings` takes only exact option values (no `"2"` → `2` coercion) and ignores undeclared keys, so a game can parse extras such as the dev `rig` next to it. Invalid config throws `ConfigError`, which the server maps to 400. (Engine agent, 2026-10-11)
- `standard52` uses Blackjack's face shape (`{rank: 'A'|'2'..'10'|'J'|'Q'|'K', suit: 'H'|'D'|'S'|'C'}`) so the Blackjack package can import it unchanged. (Engine agent, 2026-10-11)

## Blackjack table (Blackjack agent, 2026-10-11)
- The table takes the UI kit's `TableProps` shape (`view`, `events: {id, events}`, `act`, `busy`), mirrored locally in `packages/games/blackjack/src/view/contract.ts` until the UI PR lands. It plays each event batch one event at a time through a display reducer, so every card, flip, chip, and result gets its own beat. A test replays every rig and checks that the reduced display ends equal to the server's final view.
- The UI kit's primitives are API-only right now, so the table draws its own cards, chips, HUD, and action bar with the prototype's styles (prefixed `bj-`). It moves onto `@neon-cards/ui` components once they exist.
- One chip color per value: 5 cyan, 25 pink, 100 violet, 500 gold (prototype review).
- No dealer tray during betting; it appears with the first dealt card (prototype review).
- The blackjack chip burst sprays sideways and down from the player's hand, capped below the dealer row and drawn under it, so it never covers the dealer cards (prototype review).
- The desktop HUD is larger: 40px bankroll, 34px icons (prototype review).
- After a round the last bet goes back on the felt automatically (Balatro-style "one tap to go again"). When the stack drops below 5 the table sends `refill` by itself.
- Keyboard: H hit, S stand, D double, P split, Space deal, Backspace clear.
- Stable test ids for e2e: `blackjack-table` (`data-stage`, `data-busy`), `hud-bankroll`, `dealer-hand`, `dealer-total`, `hand-N` (`data-status`, `data-outcome`, `data-active`), `hand-N-total`, `bet-amount`, `chip-<value>`, `action-<clear|deal|hit|stand|double|split>`, `result-pop`.
- `pnpm --filter @neon-cards/game-blackjack dev` serves a standalone harness on :5199 that runs the rules in the browser (`?rig=split`, `?bankroll=10`, `?seed=7`, `?mute`). It's for development only; the real game talks to the Worker.


## Web shell (Platform agent, 2026-10-11)
- Routing is a 40-line History API router over a pure `parseRoute`/`hrefFor` pair (`apps/web/src/routes.ts`), not react-router. The shell has four routes (`/`, `/games/:id`, `/history?game=`, not found), and the Worker already serves the SPA fallback.
- Settings is a sheet over the current screen, opened from the HUD gear, not a route. Leaving the table to change the music would unmount the game; Balatro's options menu overlays the run the same way.
- Shell settings are `muted`, `music`, `sfx`, and `motion: 'system' | 'full' | 'reduced'` (shown as Auto / Full / Calm), stored in localStorage under `neon-cards:settings`. The HUD speaker is the master mute; the sheet has the separate music and effects toggles from the brief. The resolved motion level lands on `<html data-motion>` so CSS and the UI kit can read one attribute.
- Per-game settings resolve per key: the remembered choice if it's still offered, else the game's `defaultConfig` value if offered, else the first option. Values are never coerced (`"3"` is not `3`). The shell sends only the chosen settings as `config`; the game's `parseConfig` fills the rest.
- Games without settings skip the pre-game sheet and deal straight in, like opening a Balatro run. Games with settings always show the sheet before a new session.
- The shell owns the session: it stores the session id per game in localStorage, resumes it with `GET /api/sessions/:id` after a reload, and hands the Table `act()`. The HUD back arrow keeps the session (come back and resume); "New game" in the in-game settings sheet drops it.
- The wallet pill shows on the lobby and in `chips` games and hides in `score` games. It shows `$—` when the wallet API can't be reached rather than a fake number.
- The lobby shows an empty state until a game is registered, so the shell can land before Blackjack.
- `docs/decisions.md` is marked `merge=union` in `.gitattributes`. Every PR appends to it, so parallel PRs always conflicted on rebase; union keeps both sides' new lines.
## Engine runtime (Engine agent, 2026-10-11)
- A round ends on every action whose result is `'settling'`, not only on a phase change into it. Blackjack's `bet` from `'settling'` deals and resolves a natural in one action (settling to settling), and that round must still settle. (Engine agent, 2026-10-11)
- `setup()` stays event-free, so the merged Blackjack rules don't change. A game that deals in `setup()` gets its opening deal animated from the first view. (Engine agent, 2026-10-11)
- `act()` only accepts `human` seats, so a client can never drive a CPU seat even if the server forwards a bad seat id. A match whose `version` differs from the rules' throws instead of running old state through new rules. (Engine agent, 2026-10-11)
- Policies receive JSON copies of their view and legal actions, so a policy that mutates its input can't corrupt state or replay. A CPU loop past 1,000 actions throws as a rules bug. (Engine agent, 2026-10-11)
- The test game is "high card": each seat keeps or swaps one face-down card, the highest rank scores a point, ties all score, three rounds. The human starts each next round from `'settling'`, and the last round ends straight in `'over'`, so it covers both settle paths. A `position: 'first' | 'last'` setting puts CPU turns before the human. Policies: easy picks at random from `cpuRng`, medium swaps below 8, hard swaps below 10. (Engine agent, 2026-10-11)
- Error mapping for the Worker: `ConfigError` and `IllegalActionError` are 400, and `NotYourTurnError` is 409 (including acting on a finished match, where nobody is to act). Any other throw from `startMatch`, `act`, or `replay` (wrong seat kind, version mismatch, a policy bug) is a server bug and stays a 500. `replay` takes an optional `version` and rejects a log from other rules. (Engine agent, 2026-10-11)
## Flip 7 deck (Engine agent, 2026-10-11)
- The Flip 7 DeckSpec lives in `packages/engine` (`flip7Deck`, deck id `flip7`) per the plan, with its `Flip7Face` type, so the future Flip 7 package imports it the way Blackjack imports `standard52`. It builds one 0, n copies of each number n from 1 to 12, one each of +2, +4, +6, +8, +10, and x2, and three each of Freeze, Flip Three, and Second Chance: 94 cards. No Flip 7 rules. (Engine agent, 2026-10-11)

## UI kit (Platform UI agent, 2026-10-11)
- `@neon-cards/ui` exports the browser-side plugin types: `GamePlugin` (`rules: GameRules` from the engine, `Table`, `faceRenderer`, `juice`), `TableProps`, `EventBatch`, `CardFaceRenderer`, and `JuiceMap`. `SettingSpec` and `GameMeta` stay in the engine and are re-exported. `definePlugin()` erases a plugin's generics for the registry array instead of using `any`.
- `TableProps` was not in the contract; added to architecture.md in the shape the Blackjack table already mirrors. The Table gets the human's final `view` plus the response's `EventBatch` and plays the batch itself, so the UI animates from events and never diffs state.
- Table primitives take the engine's `CardView<Face>` (`face: null` is face-down) directly, so a view's cards render without mapping. The card component is `PlayingCard`, because the engine already exports a type named `CardView`.
- Theme tokens follow the prototype: background `#050409`, table `#0b0b12`, pink `#ff2e88`, cyan `#2ef2ff`, violet `#a64dff`, gold `#ffd23f`, bust `#ff2e5a`. Chips are 5 cyan, 25 pink, 100 violet, 500 gold. The phone composition applies below 700px, as in the prototype.
- The pixel font is Jersey 10, self-hosted through `@fontsource/jersey-10` so the app and e2e screenshots never depend on Google Fonts.
- Juice targets are an element or a `data-testid`, so game juice handlers address the same handles Playwright uses.
- The UI kit's dev gallery is a second Vite entry, `apps/web/ui-gallery.html`, whose code lives in `@neon-cards/ui/gallery`. It ships in every build as a static page with no API calls, so the verify skill and Playwright can prove primitives on the production-shaped stack. The shell's own entry stays `index` so the verify doctor's bundle check is unchanged. (Platform UI agent, 2026-10-11)
- One table composition (`TableLayout`: HUD, top, middle, bottom, controls on the felt arc) for every game. On phone the total badge drops its left spacer, as in the prototype, so the hand and badge fit 390px. (Platform UI agent, 2026-10-11)
- Long hands shrink their cards (down to 60%) once each covered card would show less than 45% of itself, so Flip 7 runs of 7+ cards stay readable on a phone. Opponent (compact) cards never shrink. (Platform UI agent, 2026-10-11)
- Opponent seats show name, a three-pip difficulty meter (easy cyan, medium violet, hard pink), a compact overlapping hand, a small cyan total badge, and a status word. The active seat gets the same pink pulse as the human's active hand; a reduced-motion user gets a steady glow. (Platform UI agent, 2026-10-11)
- The empty dealer tray during betting shows a faint "BLACKJACK PAYS 3:2"-style print (`placeholder`) instead of an empty box. Games may also omit the tray until the first deal, as Blackjack does. (Platform UI agent, 2026-10-11)
- The desktop HUD uses the Blackjack table's sizes (40px bankroll, 34px icons), so moving that table onto the kit is a visual no-op. (Platform UI agent, 2026-10-11)
- The UI kit ships `standardFaceRenderer` for the engine's standard 52 faces, so Blackjack and later poker share one card look. Flip 7's renderer stays in the gallery as the proof that faces are game-defined; the Flip 7 package owns its real one. (Platform UI agent, 2026-10-11)
## Blackjack on the engine runtime (Blackjack agent, 2026-10-11)
- `definition.seats` is `{min: 2, max: 2}`: the engine counts every seat `seatsFor` returns, including the `house` dealer. The old `{1, 1}` made `startMatch` refuse Blackjack.
- `match.test.ts` drives Blackjack through the engine's `startMatch`, `act`, and `replay`: one settlement per finished round, a natural settling inside the bet action, refill not counted as a round, and replay of a six-round session matching the live match, events, and rounds exactly.
## Blackjack polish (Blackjack agent, 2026-10-11)
- The table follows the shell's motion setting (`<html data-motion="reduced|full">`) and falls back to the OS `prefers-reduced-motion` when it runs standalone. Reduced motion stops the card sway, skips deal fly-ins, and trims the chip burst to 8 chips.
- On desktop (hover plus a fine pointer), the player's cards tilt up to 9° toward the pointer, strongest near the card, as the brief asks. Phones and reduced motion get no tilt.
- Chips render as cached `<img>` data URLs instead of inline SVG. The blackjack burst used to put about 6,000 SVG rects on screen and caused a 150 ms frame on a 4x-throttled phone; now the worst frame is about 50 ms and idle stays at 60 fps.
## Blackjack seat count fix (Platform worker agent, 2026-10-11)
- Blackjack declared `seats: {min: 1, max: 1}`, but `seatsFor` returns the player and the house dealer, and the contract counts house seats in `seats.min`/`seats.max`. The engine's `startMatch` rejects that mismatch, so every Blackjack session start failed in the Worker. Changed it to `{min: 2, max: 2}` with a test, the smallest change that unblocks the Worker API (an edit in the Blackjack project's path, logged here per AGENTS.md).

## Worker sessions API (Platform worker agent, 2026-10-11)
- The Worker drives every game through the engine's `startMatch`/`act` and stores the whole `Match` JSON in `sessions.state_json`; `seed` and `config` are also kept in their own columns for history and replay. Each step is one D1 batch (a transaction): session update, every logged action, rounds, wallet rows. Two requests racing on the same `seq` collide on the `actions` primary key; the loser returns the winner's stored response.
- `seq` is the engine's `Match.seq` (the action log's length, CPU actions included), and every session and action response returns the next one. The shell sent `seq + 1` from a client-side counter, which breaks as soon as a CPU acts; `apps/web/src/session.ts` now sends back the server's `seq` (a three-line change in the shell's path).
- Chips games get `config.bankroll` from the wallet, server-side. A player has at most one active chips session: starting one closes the others (`status = 'over'`), because two live stacks over one wallet could drive it negative. Abandoning a round mid-hand costs nothing in v1, since the wallet only moves at settlement.
- Round nets settle into the wallet as `wallet_ledger(reason 'round', ref '<sessionId>:<roundNo>')`. A `refill` event on the human seat refills a broke wallet exactly like `GET /api/wallet`, and is a no-op if the wallet was already refilled, so the two refill paths can't double-credit.
- A round's `summary_json` is `{settlements, view?}`. Only the last round finished in a step gets the closing `view`, because a CPU loop can run past one round's end into the next.
- Registry injection: `createApp(games)` builds the API over a registry. `src/index.ts` passes the production registry (`src/games.ts`); Worker tests add the engine's test-only `highCard`, so it never reaches production.
- Errors map by `name`: `IllegalActionError` is 400 and `NotYourTurnError` is 409 (also matched when a game throws its own subclass); a `parseConfig` throw is 400; anything else is a logged 500 `{error: 'internal error'}`. Error bodies are `{error: string}`.
- Sessions created by an older `definition.version` answer 409 on new actions instead of running new rules over old state.
- Local stacks set `DEV_RIG=1` through `wrangler dev --var` in `apps/worker` scripts, so rigged e2e rounds work in `pnpm dev`, `pnpm start`, Playwright, and the verify skill, and production never has it. The dev-only `seed` request field rides the same switch.

## Pixel font (Blackjack agent, 2026-10-11)
- The theme names `'Jersey 10'` everywhere, but the shell never loaded it (only `packages/ui`, which the shell doesn't import yet, pulls in `@fontsource/jersey-10`), so the built app fell back to the system monospace. `apps/web/src/main.tsx` now imports `@fontsource/jersey-10` too, the same package and version range as the UI kit, so the font is bundled and self-hosted with no CDN. Done as a small platform PR because the Blackjack screenshots need it.
## UI kit juice (Platform UI agent, 2026-10-11)
- Juice is a `JuiceMap` from event `type` to a handler `(event, kit) => void | Promise<void>`, and `usePlayback`/`useBatchPlayback` run the queue: apply the event to the display (inside `flushSync`, so the DOM is current), then await its juice. Unmapped types apply with no effect. Handlers are bivariant, so a game can type `event` as its own union.
- The kit addresses elements by `data-testid` within the NeonRoot stage, or by element. Games reuse the test ids the primitives already set (`card-<id>`, `seat-<id>`, `pot`, `player-total`) and need no refs.
- A `turn` event on a CPU seat (from `PlaybackOptions.seats`) gets a 500ms thinking beat with `actingSeat`/`thinking` set, so the Table can show the glow and a THINKING status. A human `turn` sets `actingSeat` with no beat.
- Flips happen after apply: the face is already in the DOM, a card-back cover scales out, and the face stretches in. Event application stays a pure model update, with no midpoint callback to coordinate.
- A tap anywhere while playing skips: running animations finish, waits resolve, the fx layer clears, and the remaining events apply with no juice. Playback never blocks input for longer than one tap.
- Under reduced motion, deal and flip become short fades, pops and flashes stay (they carry information), and shake, slide, and chip bursts are skipped.
- `chipBurst` takes a `ceiling` target, and its chips never rise above that element's bottom. That keeps the Blackjack win burst off the dealer tray.
- NeonRoot finds its stage and fx layer through a `useId` `data-nc-root` attribute instead of refs, which keeps the React compiler's ref rules clean and lets several roots coexist.

## UI kit audio (Platform UI agent, 2026-10-11)
- `getAudio()` returns one app-wide `AudioManager`, and the music loop and every sound effect are synthesized with WebAudio, so there are no audio assets to load. Effects port the prototype's `snd()` tones, plus `click` and a two-note `turn` chime. The loop is a 100 bpm synthwave bar cycle (Am, F, C, G): triangle bass, square arpeggio, low-passed saw pads, and a sine kick with noise snare and hats. It's scheduled 120ms ahead on a 25ms tick, so it doesn't drift with frame rate.
- Persistence stays with the shell (`apps/web/src/settings.ts` already stores `muted`/`music`/`sfx`). The manager holds `{muted, music, sfx, volume}` in memory, and the shell pushes changes with `update()`. One source of truth, no second localStorage key.
- No AudioContext exists before the first `pointerdown` or `keydown` (capture phase) or an explicit `unlock()`. That satisfies autoplay rules, and `play()` is a silent no-op until then. `startMusic()` before the unlock is remembered and starts once unlocked.
- Gains: master is `volume`, or 0 when muted; the music bus is 0.55 or 0; the sfx bus is 1 or 0. Changes ramp with `setTargetAtTime`, so toggles never click.
- NeonRoot routes juice `sfx` to the shared manager by default. `useSoundToggle()` gives the Hud's `sound` prop from the same manager.
- Tables own their top bar (the bankroll pill is a juice target: chips fly into it), so the shell doesn't draw a second HUD over a live table. It passes its sound and settings buttons as `TableProps.hudIcons`, which the table renders at the right of its bar, matching the mock's single top row. Blackjack already had the slot. (Web shell, 2026-10-11)
- Over a live table the settings sheet adds History, Lobby, and New game, so the in-game HUD stays as minimal as the mock: no back arrow on the felt. Lobby keeps the session for resume; New game drops it. (Web shell, 2026-10-11)
- Sheets are portaled to `<body>` at z-index 100, so a table's transforms (screen shake) and its fx layers can't trap or cover them. (Web shell, 2026-10-11)
- Blackjack is registered in `apps/web/src/games.ts` from its exports (`rules`, `BlackjackTable`) without touching its package. The registry entry injects an sfx muted by the shell's mute and effects settings until the UI kit's audio manager lands. (Web shell, 2026-10-11)
- `?rig=` and `?seed=` on a game URL flow into `config` (matching the prototype's `?rig=`), so e2e and manual testing rig real server sessions. A rigged URL always starts a fresh session instead of resuming. Production rejects both with 400. (Web shell, 2026-10-11)
- The API client serializes behind the very first request. On a fresh visit the lobby's wallet read and the game's session create raced cookieless, each minted a different anonymous player, and the session then 404'd as "session not found". Waiting for the first response (which sets the cookie) fixes it at the one place every call passes through. (Web shell, 2026-10-11)
- Resuming a stored session that is no longer `active` (closed when a newer chips session started) drops it and deals a new one. (Web shell, 2026-10-11)

## Blackjack e2e (Blackjack agent, 2026-10-11)
- `e2e/blackjack.spec.ts` plays every moment through the shell and the real Worker on phone and desktop: betting, deal, stand, hit, double, split (with double after split), bust, blackjack, push, dealer blackjack, refill, resume after reload, and history. Each test is a fresh browser context, so a fresh player with a 1,250 wallet. Shoes are stacked with `/games/blackjack?rig=<name>`, the sanctioned DEV_RIG path.
- The table root keeps the last settled round as `data-rounds`, `data-last-outcomes`, `data-last-statuses`, `data-last-net`, and `data-last-dealer`, plus `data-animating`. The felt is swept after every round, so assertions need a result that outlives the animation.
- The blackjack test checks the prototype-review fix directly: every burst chip's top edge stays below the dealer hand's bottom edge.
- Screenshots: one CSS-scale JPEG (quality 85) per moment and viewport, saved to the test output (CI artifact `playwright`). With `SCREENS_DIR=docs/reference/screens` the same image is also written there and committed. JPEG because the CRT grain makes PNGs about 370 KB each.
- The dealer row is `visibility: hidden` while empty (after its fade-out), not just transparent, so it's truly absent during betting.
- Rebet: after a reload, the table re-places the last bet from `view.lastBet`, because the chip memory is gone. It never rebets right after a refill, so a fresh 1,250 isn't staked automatically.
## Web shell on the UI kit (Platform agent, 2026-10-11)
- The shell renders inside the kit's `NeonRoot`, so the edge swirl, CRT pass, juice layer, and self-hosted Jersey 10 come from `@neon-cards/ui`. The shell's own copies of the plugin types (`apps/web/src/plugin.ts`), CRT overlay, background gradient, wallet pill, and HUD icons are deleted. PR #20 had loaded Jersey 10 in `apps/web/src/main.tsx` while the shell didn't import the kit; that import and the web app's `@fontsource/jersey-10` dependency are removed now that `@neon-cards/ui` loads the font.
- The kit stage is fixed and clips overflow, so each shell screen is `position: absolute; inset: 0; overflow-y: auto` and scrolls on its own.
- The shell HUD is the kit `Hud`. Bankroll is the kit pill (`hud-bankroll`), hidden while the wallet is loading or unreachable rather than showing `$—`, matching how a table hides it for `score` games. This replaces the earlier `$—` decision.
- Shell settings stay the persisted source of truth (`neon-cards:settings`); App pushes `muted`, `music`, and `sfx` into the kit audio manager with `getAudio().update()`, so the kit's juice sounds honour the same switches as Blackjack's own sfx.
- Tiny fix in `packages/ui`: `TableProps` gains `hudIcons?: ReactNode` so tables render the shell's sound and settings buttons in their own top bar (already in the architecture contract for Blackjack).
- Tiny fix in `packages/ui`: `prefersReducedMotion` and `useReducedMotion` read `<html data-motion>` first, so the shell's Calm/Full setting drives kit juice and count-ups, not only the OS preference.

## Shell swirl and music (Blackjack agent, 2026-10-11)
- Platform's shell-on-the-kit change landed the `NeonRoot` stage and audio-level sync first, so this PR only adds what was still missing. The swirl is `static` when the shell's motion setting resolves to reduced, because the kit's `auto` mode only reads the OS media query and misses the in-app toggle. The shell also calls `startMusic()` once. The manager waits for the first gesture to create its AudioContext, so the synthwave loop starts on the first tap. Blackjack keeps its own table sfx, as Platform wired it.
## Adding a game guide (Platform agent, 2026-10-11)
- `docs/adding-a-game.md` is ordered the way a game is built: package, rules, DeckSpec, seats, CPU policies, settings, React plugin, the two registry lines, e2e. It points at Blackjack for house games and at the engine's test-only High Card for CPU seats and settings, because Flip 7 has no worked example yet.
- The guide asks each game to export its browser plugin as `plugin` (built with `definePlugin`) next to `rules`, so the web registry line is one import. Blackjack predates this and is wrapped in `apps/web/src/games.ts`.
- The pre-game settings sheet is built but no registered game has `meta.settings`, so its e2e is the first such game's job (Flip 7). The verify map now documents its test ids (`shell-pregame`) instead of listing it as planned.

## Chip images (Blackjack agent, 2026-10-11)
- Kit chips render as an `<img>` of a cached SVG data URL (`chipSrc`) instead of inline SVG with a few hundred rects. Inline SVG re-rasterizes while it moves: on a 4x-throttled phone, a 24-chip burst had an 83ms first frame with inline SVG and no frame over 17ms with images. The pixels and colors are unchanged. Done as a small UI PR ahead of moving the Blackjack table onto kit primitives, because the blackjack burst is the one big moment and the brief asks for 60fps on mobile.
## Multi-seat proof in the real app (Platform agent, 2026-10-11)
- The pre-game sheet, opponent rows, and paced CPU playback were each proven alone (shell unit tests, UI gallery, Worker tests), but never together on the real path, because no registered game has CPU seats or settings until Flip 7. The engine's test-only High Card game is now a dev game: `createApp(games, devGames)` adds it to the registry only on requests with `DEV_RIG=1`, and the shell's `devGames` make `/games/high-card` routable but unlisted. The contract's "never in a production registry" still holds; a deployed Worker answers 404 for it. Contract updated.
- High Card's table lives in the shell (`apps/web/src/dev/high-card.tsx`), composed only from packages/ui (`TableLayout`, `OpponentRows`, `Hand`, `ScoreBadge`, `StatusBadge`, `ActionBar`, `usePlayback`), so it doubles as a worked multi-seat table for the Flip 7 project. It plays each batch on its own model and syncs cards and scores from the server view once playback ends, keeping the last KEEP/SWAP word per seat.
- `e2e/shell-multiseat.spec.ts` is the DoD proof on phone and desktop: settings → `config` in the request → three hard CPU seats; leading CPU turns resolved in the create response and played as cpu-1, cpu-2, cpu-3 with THINKING beats (over a second in total); round end, history, resume after reload, and remembered settings.
## Deploy (Platform agent, 2026-10-11)
- Agents can't read repo secrets (`gh secret list` answers 403), so CI's new `deploy` job reports whether `CLOUDFLARE_API_TOKEN` is set on every run (presence only, never the value) and deploys only on a push to `main` with the secret present, after `checks` and `e2e` pass. PRs never deploy.
- `pnpm run deploy` is now `scripts/deploy.sh`: build, find or create the `neon-cards` D1 database by name, apply remote migrations, deploy. It writes a gitignored `apps/worker/wrangler.deploy.toml` with the real database id next to `wrangler.toml`, so relative paths resolve and the tracked config keeps the local placeholder. The manual "paste the database id" step is gone, and CI and humans deploy the same way. The worker package's own `deploy` script is removed because it deployed with the placeholder id.
## Prototype-review recheck (Quality agent, 2026-10-11)
- Rechecked the four prototype-review fixes on the real app at 390x844 and 1440x900: no dealer tray during betting, the burst stays under the dealer's cards, the desktop HUD is 40px with 34px icons, and chips are 5 cyan, 25 pink, 100 violet, 500 gold in the rack, the pot, and every flying chip. All four were already on main.
- One leftover burst bug: each burst chip waited out its stagger delay (up to about 280ms) untransformed at the burst layer's top-left corner, so chips flashed above the dealer row, behind the bankroll pill. The burst animation now uses `fill: 'backwards'`, so a chip holds its start pose at the player's hand until it launches. This is a one-word edit in the Blackjack project's `juice.ts`, made by Quality because it's the burst-placement fix from the prototype review.

## Platform DoD audit (Platform agent, 2026-10-11)
- `docs/platform-status.md` records each Platform Definition of done item as met or not met, with the test, e2e spec, or verify run that proves it, and what's left. `docs/plan.md` links it from the Definition of done. Every Platform item is met. The open items belong to other projects (Blackjack moment e2e, PR #21) or need Gal (a `CLOUDFLARE_API_TOKEN` secret to turn on CI deploys).
- A Blackjack round played through the verify skill (unrigged, plus blackjack, split, and double rigs, at phone and desktop) found no platform-side breakage, so this audit has no fix PR for it.

## History and lobby declutter, B9 (Quality agent, 2026-10-11)
- The history filter (All / Blackjack) renders only when more than one game is listed. A row names its game only when the list mixes games, so a one-game list never repeats "Blackjack".
- Row times are short and relative ("now", "5m", "3h", "2d", then "Oct 9"). The full timestamp stays in the `<time>` element's `title` and `dateTime`.
- Each row now says what happened: an outcome word per hand ("BLACKJACK" in gold, "WIN", "BUST", "LOSE · PUSH" for a split), the hand as small suit-colored card labels, and the net. Contract change: `GamePlugin` gains an optional `recap(summary)` that returns `{outcome, tone?, hands?}`. The shell draws the hands with the plugin's own `faceRenderer.label` and `tone`, so it never reads a game's faces. Without `recap`, a row shows only the net and the time.
- Blackjack's `recap` lives in the shell (`apps/web/src/blackjack-recap.ts`) and is attached in the registry entry in `apps/web/src/games.ts`, the same way the shell already wraps Blackjack's sfx, so the Blackjack package is untouched. When Blackjack exports its own `plugin` (PR #33), it can move `recap` into it.
- The lobby tile shows only the game's title. The "Chips" tag and the two-line rules description are gone, Balatro-style: the table teaches the game. `meta.description` stays in the contract for future use.
## Music loop gating (Quality agent, 2026-10-11)
- B2 from the playtest: the shell's `startMusic()` call (PR #23) made the loop play, but the manager kept scheduling it at zero gain while muted or with Music off (52 oscillators a round while muted), and it stopped listening for gestures after the first one even when `resume()` failed. The loop is now scheduled only while it can be heard: unlocked, `startMusic()` wanted, not muted, Music on, volume above 0, and the tab visible. Turning Music back on restarts the loop from the top of the progression, which is how Balatro's music fades back in.
- Unlock listens for `pointerdown`, `touchend`, `click`, and `keydown`, because iOS Safari only resumes audio from `touchend` or `click`. Listeners stay attached until the context actually runs, and come back if the context is suspended or interrupted later (iOS after a call or a lock), so the next tap restores the music.
- The loop pauses while the tab is hidden (`visibilitychange`). Persistence is unchanged: the shell's `neon-cards:settings` stays the single source of truth.
- `e2e/audio.spec.ts` proves this in the real shell by counting `OscillatorNode` starts while the lobby is idle. Audio has no DOM to assert on, and the counts don't depend on a speaker.
## Reshuffle cue (Quality agent, 2026-10-11)
- B7 from the playtest: the `shuffle` event played with no feedback. It now gets a short Balatro-style beat (about 0.8s) before the next bet lands: six card backs with a cyan glow appear where the dealer tray sits, riffle apart left and right, snap back together, and fly up to the shoe that cards deal from. A riffle sound plays with it (ten quickening square ticks, then the card snap). There's no text label. Reduced motion only fades the stack in and out. It happens about once every 45 rounds, so the extra time doesn't slow play.
- The visual is `riffle(layer, at, w, h, shoe)` in `view/juice.ts`, a self-contained helper, so the kit-table rewrite (PR #33) can call it from a `shuffle` juice handler. The sound is the Blackjack `sfx.ts` `shuffle` tone; once #33 moves the table to the kit's `kit.sfx`, the tone belongs in the kit manager.
- `e2e/blackjack-reshuffle.spec.ts` fast-forwards a seeded session through the public actions API (bet 5, stand) until the shoe is below 25%, resumes it in the UI, presses DEAL, and asserts that the six `shuffle-cue` card backs appear and clear before the deal, and that the shoe is full again.
## Flip 7 rules (Flip 7 agent, 2026-10-11)
- Rules follow the Flip 7 spec (Ruleset 3.1, with its section 12 overrides) exactly, including every UNVERIFIED ruling it adopts: a seat holding cards when the initial deal reaches it is asked Hit/Stay, the hit/stay loop starts left of the dealer, a lone Second Chance counts as a card for Stay, a Second Chance-cancelled repeat still counts as one of the three Flip Three flips, a queued Freeze or Flip Three whose target is no longer active is discarded, nested Flip Threes resolve depth-first, and both piles empty ends the round.
- The rules run as a plain-JSON work stack (`turn`, `deal`, `draw`, `flip3`, `assign`, `resolve` tasks) that pauses at each decision and resumes on the next `apply()`. A round can stop anywhere in a chain (a Flip Three inside a Flip Three inside the initial deal) and survive a request boundary, D1, and replay.
- `setup()` builds the shoe and picks the dealer but deals nothing: the game starts in stage `ready` with the human to send `nextRound`. The contract keeps `setup()` event-free, and dealing there would hide the opening deal (and any CPU action cards in it) from the table's event playback. The table sends that first `nextRound` itself.
- A Freeze or Flip Three with only one legal target, a set-aside card with only one active seat, and a second Second Chance with only one recipient resolve automatically. They are not decisions, so nobody taps through them.
- Faces use the engine's `flip7Deck` shape (`{kind: 'modifier', op: 'add' | 'times'}`), not the spec's `plus`/`times2` sketch.
- Line cards move to the discard pile when the next round starts, not when the round ends, so the scoring screen can still show every line. Nothing draws in between, so the reshuffle math is unchanged.
- The Flip Three card goes to the discard pile when its three flips end (complete or bust), or with everything else on a Flip 7.
- Events are the spec's list minus the ones the table can read from others: no `ModifierAdded`, `ActionDrawn`, `FlipThreeProgress`, or `TurnPassed` (a `CardDealt` carries the face and its source, and the engine's `turn` events mark CPU turns). `ActionDiscarded` is added for a queued action whose target went inactive.
- Seats are `you` plus `cpu-1`..`cpu-3`, all CPUs at the table's difficulty. `settle()` returns 0 for every seat; points live in the game.
- Dev rigs (`config.rig`, DEV_RIG=1 only) list the faces each seat draws next (`you=5,5;cpu=12,11,10`), pulled out of the shoe so card ids stay unique; `total:you=190` starts a score. A rigged game puts the dealer last so the human is dealt first. Named rigs: `flip7`, `bust`, `freeze`, `flip3`, `second`, `mods`, `win`; each gives the CPUs 12, 11, 10, where a Medium CPU stays.
- Tests: every edge case in spec section 6 (E1 to E23) has a case with literal results, plus whole random-play games at 1 to 3 opponents that check all 94 cards are conserved after every step, a seeded replay through the engine, and a pinned seeded opening.

## Flip 7 CPU policies (Flip 7 agent, 2026-10-11)
- The policies live in `packages/games/flip7/src/rules/policies/` (`counting.ts`, `easy.ts`, `medium.ts`, `hard.ts`) and ship as `rules.policies`. Every threshold is a named constant in its policy file (spec section 12, point 6).
- Card counting works over the 22 face kinds. Hard's draw pile is the full deck minus the discard, limbo, and every line, or the discard alone when `drawCount` is 0. Medium's estimate subtracts only the table. Real games check that the pile's size equals `drawCount` at every CPU decision.
- Policies are stateless, so Easy can't roll its per-game threshold (15..25) once at game start. Instead it hashes the seat id, the seat order, and the first round's dealer (worked back from the current dealer and round number). That keeps T fixed for the whole game and varies it by seat and opening dealer. The 10% whim and every random target come from the policy rng.
- Hard runs the spec's depth-3 expectimax on the exact pile. Its memo is keyed on the line's scoring shape (numbers, x2, + sum, Second Chance) and the remaining depth, not on the pile, as the spec allows. A decision takes well under 5 ms (200 decisions in under 1 s is tested). Freeze and Flip Three draws count as neutral for the drawer.
- Hard's scoreboard rules: it stays when its projected score reaches 200 and beats every opponent's projection, and it hits when a locked (stayed or frozen) opponent already projects to 200+ and staying can't beat them. The margin is +3 when leading by 40+ and -3 when trailing a leader at 150+ by 60+.
- Hard's Freeze skips opponents whose projection already reaches 200 (freezing them would bank their win) and opponents with more than a 50% chance of busting on the next draw. It aims at the highest threat (projection + 8 per unique number + 6 for a Second Chance - half the line value). If nobody qualifies, it freezes itself when its line is worth 20+ and its bust chance is above 35%, and otherwise freezes the opponent with the smallest line.
- Hard's Flip Three uses an exact 3-draw enumeration of each target's expected round value. On itself it scores the expected gain; on an opponent it scores that opponent's expected loss. The best score wins, so a Flip 7 gift scores low naturally. Set-aside cards go through the same Freeze and Flip Three logic one card at a time, because the view doesn't show earlier assignments and the Freeze/Flip Three split isn't applied.
- Hard passes a Second Chance to the recipient it helps least (bust chance × line value), with ties going to the lowest total. Medium follows spec 8.5 as written. When every opponent holds 5+ unique numbers and Medium's own bust chance is 20% or higher, its "least-bad opponent" for a Flip Three is the one with the fewest unique numbers.
- Strength over 150 seeded head-to-head games each, alternating seats: Hard beats Easy 111 times, Medium beats Easy 106 times, and Hard beats Medium 100 times. The tests assert at least 100, 95, and 85.
## Phone dealer row fit (Quality agent, 2026-10-11)
- On phone the dealer hand never grows past the room the dealer row has: the centering spacer, the tray, and the total badge must fit the screen width (`dealerRoom` in `layout.ts`), and the tray never gets narrower than two cards. On a 390px phone that keeps the mock's two-card tray for every hand and overlaps the cards more as the dealer draws, instead of widening the tray until the total badge ran off the right edge (B4 in the Quality playtest). Desktop is unchanged. Made by Quality in the Blackjack project's `layout.ts`, the smallest fix; `e2e/quality-long-hands.spec.ts` checks a seven-card dealer hand every frame on phone and desktop.
## Long player hands (Quality agent, 2026-10-11)
- A player hand of four or more cards shrinks its cards (down to 60%) once a covered card would show less than 30% of itself, following the UI kit's long-hand rule. On a 390px phone a six-card hand now fits inside the screen and above the action buttons, and every buried card shows its rank (B10 in the Quality playtest). Hands of up to three cards are unchanged, so the prototype's three-card bust fan still reads the same.
- A long fan tilts at most 10° each way, and a hand of four or more cards is raised so its lowest corner hangs no lower than a three-card hand. Before, the outer cards of a six-card fan dipped into the button row on desktop too. Made by Quality in the Blackjack project's `layout.ts`; `e2e/quality-long-hands.spec.ts` checks the six-card hand on phone and desktop.
## Dealer tray between rounds (Quality agent, 2026-10-11)
- The empty dealer tray flashed for about a quarter second after every round: the cards faded out, then the row's own 250ms opacity transition played on the empty box. The tray now fades out with the cards, and once it is hidden it has no transition of its own, so the empty outline never shows (B6 in the Quality playtest). `e2e/quality-dealer-tray.spec.ts` watches every frame from stand through the next deal on phone and desktop.
## Blackjack burst (Quality agent, 2026-10-11)
- The blackjack chip fountain sprayed from the middle of the player's hand and stayed there, so on a phone it hid the winning ace and king, and on desktop it read as a tight cluster instead of the prototype's table-wide spray (B11 in the Quality playtest). It now sprays from the gap between the hands, across the width of the table, and every chip stays in the open band under the dealer row and above the player's cards. The player's hand paints above the burst and the dealer row paints above both, so neither hand is covered. `e2e/quality-burst.spec.ts` checks both viewports: no chip meets a dealer card or a player card, none sits in the top-left corner, and the spray is wider than half the screen.
## Quality: no rebet after a refill (Quality agent, 2026-10-11)
- B3: a refill is a fresh start, like a new Balatro run, so it clears the last bet. The rules set `lastBet` to 0 on `refill` (the suggested bet drops to the 5 minimum), and the table only auto-rebets `view.lastBet` (`rebetChips`), which replaces the table's one-shot `refilled` flag. After going broke on an all-in the HUD settles on $1,250 with an empty felt instead of putting the whole refill back at risk. Capping the rebet at the minimum was rejected: a chip the player didn't place still reads as "my money is on the table". This is an edit in the Blackjack project's paths, the smallest one that fixes the bug.
- B8: the auto-rebet comes from `view.lastBet`, not only from chip memory. When the table mounts on a finished round it puts that bet back on the felt, so a reload or a trip to History keeps it, the same as after a round played in place. A bet placed by hand and not yet dealt is still client-only and is dropped on reload. (Quality agent, 2026-10-11)
- The table's `data-busy` now stays true for the frame between a server response and the playback effect. It used to drop, and the split e2e read the pre-split hand. (Quality agent, 2026-10-11)
## Blackjack tap-to-skip (Quality agent, 2026-10-11)
- A tap anywhere or any non-modifier key during a Blackjack event batch fast-forwards it, with the UI kit's skip semantics: running effects finish, the fx and burst layers clear, pending waits resolve, and the rest of the batch applies with no juice and no sound. Playtest bug B5: rounds took 3.7 s or more and taps changed nothing, because the table runs its own playback loop instead of the kit's `usePlayback`.
- The table keeps its own juice and gets a small skip controller (`view/skip.ts`) instead of moving onto `usePlayback` here. Moving the table onto the kit is the Blackjack project's open PR #33, which brings the kit's skip with it. This is the smallest change that fixes B5 on main now, in the Blackjack project's path, made by Quality because B5 was assigned to Quality.
- If a skip lands on a finished round whose result pop hasn't shown yet, the final hands and a short result pop hold for 450 ms, and then the felt sweeps quickly (120 ms, no stagger). A second tap ends the hold. That follows Balatro: hurrying the scoring still shows you the score. A skipped blackjack drops the gold flash and the chip burst, but keeps the pop and the money.
- A tap or key while the request is still in flight (before playback starts) doesn't skip ahead, so an accidental double tap on DEAL never eats the deal animation. A key press that skips doesn't also act: the table is busy, so Space can't deal the next round.
- Measured with the playtest's `pacing.mjs`: a blackjack round with taps went from 3,904 ms to 868 ms, and untapped rounds kept their full timing. `e2e/blackjack-skip.spec.ts` (a blackjack spec, in the Blackjack project's path, for the same reason) covers a tap on a blackjack, a tap mid-deal, a key during dealer play, and the full moment with no tap, checking the wallet and history every time.
- The reshuffle riffle (B7, landed while this was open) uses the same skippable wait. A tap during the cue finishes the card-back animations and skips the trailing beat; a tap that jumps past the `shuffle` event commits it with no riffle.
- The burst origin and the dealer-tray fade that landed with the long-hand and empty-tray fixes stay. An unskipped blackjack still sprays from the gap between the hands, and the tray still leaves with the cards. A skip shortens that sweep to 120 ms with no stagger.
## Workers Builds deploy (Platform agent, 2026-10-14)
- Cloudflare Workers Builds deploys on every push to `main`. The build command is `pnpm run build` at the repo root. The deploy command is `cd apps/worker && pnpm exec wrangler d1 migrations apply DB --remote && pnpm exec wrangler deploy`.
- `apps/worker/wrangler.toml` now has the production D1 id `dafeddad-28c4-4a44-b8c5-ae91530aa082` (database `neon-cards`, already created). The placeholder id and its comment are gone. Local `wrangler dev` and `wrangler dev --local` still use a local D1; the id only names the remote database, so `pnpm dev` and `pnpm verify all` do not need a Cloudflare login.
- `wrangler` is a dependency of `@neon-cards/worker`, not a devDependency, so `pnpm exec wrangler` inside `apps/worker` resolves when the install omits devDependencies.
- `esbuild`, `workerd`, and `sharp` are allowlisted in `pnpm-workspace.yaml` `onlyBuiltDependencies` and in the root `package.json` `pnpm.onlyBuiltDependencies`. pnpm 10.33 applies the workspace file after the package.json field. Those build scripts have to run or `wrangler deploy` has no esbuild or workerd binary.
- The GitHub Actions `deploy` job is removed. It would race Workers Builds on every push to `main`. `scripts/deploy.sh` (`pnpm run deploy`) is the same build, remote migrate, and deploy sequence for a manual run, and it uses `wrangler.toml` as committed. It no longer creates a database or writes `wrangler.deploy.toml`.
## Workers Builds previews (Platform agent, 2026-10-14)
- PR builds ran `pnpx wrangler preview` from the repo root. That installs a fresh Wrangler outside the workspace, so pnpm skips the esbuild and workerd build scripts, and Wrangler 4.151 then exits because `wrangler.toml` has no `previews` block.
- There is no `non_production_deployment_command` field. The non-production command is `previews_base_config.deploy_command` on the Worker build config, and `deploy_command` on the branch trigger. Production trigger `810a14e2-aa3e-45ee-9d23-39f7a89feea5` stays the main migrate-and-deploy command.
- `wrangler versions upload` fails on a preview build: Workers Builds sets `WRANGLER_CI_MATCH_TAG` to the preview script, which is not the `neon-cards` worker named in `wrangler.toml`. Preview builds run `cd apps/worker && pnpm exec wrangler preview` instead. `wrangler.toml` has an empty `previews` block, which that command requires. Assets and the compatibility date stay top-level, and the preview does not receive the production D1 binding. The command uses the workspace Wrangler, so the allowlisted esbuild and workerd install scripts from `pnpm install` are the ones that run.
## Abandoned hands are forfeited (Quality agent, 2026-10-11)
- Reverses "Abandoning a round mid-hand costs nothing in v1" from the Worker sessions API section. Playtesting showed it was a free take-back: deal, see a bad hand, then press New game, open a second tab, or load any `?rig=`/`?seed=` URL, and the bet came back with no history row. Balatro has no undo, and a dealt hand has to be either finished or lost.
- Closing a chips session (the only way is starting another one) forfeits its unsettled round: the chips the human has staked are recorded as a lost round (`rounds` row with `net = -staked` and `summary.forfeit: true`) plus a `wallet_ledger` row with reason `forfeit`. Then the wallet is read, so the new session sits down with what's left. An all-in forfeit then refills once, the same as losing the hand would.
- Forfeit, not "settle the hand as a stand". Standing would finish a hand the player never chose to finish, and it would need game-specific play; a forfeit costs exactly what the player put on the felt and is the same rule for every chips game.
- The engine contract gains an optional pure hook, `GameDefinition.staked(state, seat)`, which returns the chips a seat has committed to the unsettled round (0 when none); 'chips' games must implement it. The Worker can't read a game's stack from its state, so the game has to report it. Contract updated in architecture.md.
- Blackjack's `staked` is the sum of its hand bets while `playing` (doubles and splits included), and 0 otherwise. This is a 4-line edit in the Blackjack project's `definition.ts`, made by Quality as the smallest change that closes the exploit.
- Undealt chips on the felt during betting are client-only and never left the wallet, so they aren't staked and leaving them costs nothing.

## One bankroll number (Quality agent, 2026-10-11)
- The table pill subtracted chips that were still the player's: an undealt bet on the felt, the auto-rebet after a round, and a wager in play (the wallet only moves when the round settles). History and the lobby show the wallet, so the two pills disagreed. For example a won $100 sat as $1,275 on the table and $1,375 in history.
- The pill now shows the wallet everywhere. `bankrollOf` adds the in-play hand bets back onto the stack while a round is being dealt or played, and shows the stack as-is while betting or settling, which is when the stack already equals the wallet. The pot and the bet readout still show the chips at risk, and the chip buttons still refuse a bet the stack can't cover.
- The blackjack moment specs asserted the old short number (and one of them already asserted the wallet was $50 higher). Those expectations now match the wallet. A small edit in the Blackjack project's table and its e2e, logged here.
- A forfeited hand has no outcome yet, so the history recap (which skips an unsettled hand) would have shown only the net. `blackjackRecap` now labels that row FORFEIT and draws the cards that were on the table. `RoundSummary` in the UI kit gains the optional `forfeit` flag the contract already stores on `summary`.
## Bugfix merge (Blackjack agent, 2026-10-14)
- Already on main, so this branch does not repeat them: B2 and B7 as PR #37, B9 as PR #39, B4, B6, B10, and B11 as PR #40, B3 and B8 as PR #36, B5 as PR #43. PR #38 was closed as the duplicate of #36. PR #41 was closed because its riffle cue is the second commit of #37. PR #42 was closed because the long-hand shrink is in #40.
- This landing is B1 (forfeit an abandoned hand) and B12 (the table pill shows the wallet). After B12, a skipped $25 blackjack shows $1,287 on the table, the same number as the wallet. The skip spec was written against the old short pill ($1,262). The rebet spec expects $1,300 after a $50 win, with $50 still on the felt. PR #36 still expected $1,250.
- PR #34 is closed as superseded by this landing. Its patch is in this branch, rebased onto main, so the original head cannot fast-forward.
- Draft PR #30 (`numberPop` ceiling) and draft PR #33 (rebuild the table on kit primitives) are closed. The current table already caps the blackjack pop in the gap under the dealer, and #33 was written against the table from before B3–B12. Merging it would drop those fixes. A kit migration can be a new PR on top of this main.

## Faster CI (Platform agent, 2026-10-14)
- Before, on main: GitHub Actions run [38650085225](https://github.com/gertzgal/neon-cards/actions/runs/38650085225) (`98de7bd`, the reshuffle cue). Wall clock **6m 31s** (22:48:11Z to 22:54:42Z). The e2e job was 6m 17s, and the Playwright step inside it was **5m 28s on one worker**. `checks` was 1m 3s (install 7s, typecheck 22s, lint 9s, unit tests 12s, build 1s). Installing Chromium was 25s. `actions/setup-node` with the pnpm store was about 4s, then install linked in 7s.
- After, cold caches, tests executed: [run 38655767263](https://github.com/gertzgal/neon-cards/actions/runs/38655767263). Wall clock **4m 9s** (23:42:57Z to 23:47:06Z). `phone` Playwright was 3m 10s and `desktop` was 2m 59s, overlapping. Setup was 34–36s and missed every lockfile cache: pnpm install plus a full Chromium download. Lint was 10s, typecheck 14s, unit tests 20s. An earlier cold install on the previous lockfile ([run 38654337700](https://github.com/gertzgal/neon-cards/actions/runs/38654337700)) took 7–9s for `pnpm install` and 29s to download Chromium.
- After, warm lockfile caches, tests executed again: [run 38656511921](https://github.com/gertzgal/neon-cards/actions/runs/38656511921). Wall clock **4m 33s** (23:50:31Z to 23:55:04Z). This tree also has the forfeit spec that landed on main, so Playwright itself was longer (`phone` 3m 27s, `desktop` 3m 53s). The install caches hit. Deps restore cut setup from 11s to 6s on unit and from 9–11s to 8–9s on lint and typecheck. On e2e, setup fell from 34–36s to 25–27s: Chromium was restored, and the rest is `playwright install-deps` for the OS libraries. `tsbuildinfo` restored in 1s (typecheck still ran, 22s). Vite `apps/web/dist` missed because `apps/web` and `packages` had changed; the build was 1–2s. Putting four browsers on one runner ([run 38654384013](https://github.com/gertzgal/neon-cards/actions/runs/38654384013)) took 8m 12s and failed the timing specs, which is why CI shards viewports instead.
- `lint`, `typecheck`, `unit`, and `e2e` are separate jobs, so the wall clock is the slowest one. Deploy stays on Cloudflare Workers Builds, not in this workflow. A pull request that does not touch a task's paths skips that task. A push to `main` always considers every path. On top of that, each task stores a pass marker keyed by the git blob hash of its inputs, so an identical tree does not run the command again.
- Playwright stays `fullyParallel`. Each test is a new browser context, so its own `nc_player` cookie, wallet, and session, and each worker is its own `wrangler dev` and a wiped local D1 (`apps/worker/.wrangler/e2e-<port>`, ports from 8800). CI does not put four browsers on one runner: [run 38654384013](https://github.com/gertzgal/neon-cards/actions/runs/38654384013) did, and the skip-timing specs measured a tap at 4.8–6.2s against a 1.8s budget, the burst and dealer-tray specs missed their frame counts, and the three-seat spec saw `SWAP` before `THINKING`. CI shards `phone` and `desktop` onto two runners with `E2E_WORKERS=1` each, which is the load the timing specs already pass under. Local runs and `pnpm verify` still use one stack.
- Duplicate e2e removed, real flows kept. `e2e/smoke.spec.ts` repeated `GET /api/health` (already `apps/worker/test/health.test.ts`) and the shell; the lobby spec now checks the 1,250 wallet and that `/history` is served. `e2e/blackjack.spec.ts` opens history from the table settings sheet and checks `history-outcome` and `history-hands` (the B9 row). `e2e/shell-blackjack-round.spec.ts` came back on main with the forfeit flow and the wallet pill, so it stays, and it imports the shared fixture. The gallery spec keeps one Flip 7 table (three CPU seats, phone stacked and desktop side by side, `+4` and Second Chance), the sheet (`FREEZE` and `A♠`), reduced motion reaching the end state, and the overlap hit-test. Gallery betting, the mock composition, one- and two-seat rows, paced juice, tap-to-skip, and gallery audio are already covered by the blackjack moments, `layout.test.ts`, `playback.test.ts`, `e2e/shell-multiseat.spec.ts`, and `e2e/audio.spec.ts`.
- The heads-up multi-seat test no longer asserts the 500ms `THINKING` label. Under four browsers that label can flip to `SWAP` before the next poll, which failed once locally. It still requires the observer to see `cpu-1` act after the human. The three-seat test still asserts `THINKING` and the full second of beats.
- Caches, one archive each: pnpm store plus `node_modules` plus the workerd binary under it and `~/.wrangler`, keyed by the lockfile; Playwright Chromium only (no Firefox or WebKit), keyed by the lockfile; Vite `apps/web/dist`, keyed by the `apps/web` and `packages` trees; `tsbuildinfo` from `incremental: true` in `tsconfig.base.json`, with a restore-key so a changed file typechecks from the previous info; the pass markers above. Measured hit savings against the cold run: deps restore saves about 5s on a check job (11s setup to 6s) and skips the 7–9s install; Chromium restore skips the 29s download; `tsbuildinfo` restores in 1s; a Vite hit skips the 1–2s build. A pass-marker hit skips the command: unit did that on [run 38654384013](https://github.com/gertzgal/neon-cards/actions/runs/38654384013) and the job finished in 17s instead of running the 20s test step. `pnpm verify all` is unchanged and still starts one stack on port 8790, which does not collide with the e2e ports.
- Small edits in the Blackjack-owned specs `e2e/blackjack.spec.ts` and `e2e/blackjack-reshuffle.spec.ts`: they import the shared fixture so each test lands on its worker's D1, and the history assertions from the shell spec also live in `blackjack.spec.ts`. Specs that landed on main while this was open (`e2e/blackjack-rebet.spec.ts`, `e2e/blackjack-refill.spec.ts`, `e2e/blackjack-skip.spec.ts`, `e2e/quality-burst.spec.ts`, `e2e/quality-dealer-tray.spec.ts`, `e2e/quality-long-hands.spec.ts`) get the same import. Without it, four workers would share one D1.
## Quality retest (Quality agent, 2026-10-14)
- Played main at `305a0ed` on phone (390×844) and desktop (1440×900). B9, B2, B7, B4, B6, B10, B11, B3, B8, B5, B1, and B12 are on main and checked. New game during a dealt 16 forfeits the $25: the pill and the wallet are $1,225, and history says FORFEIT. With $100 on the felt the pill stays $1,250; after the win it is $1,350 on the table, in History, and on the lobby. A tap on `b7a9acf` settles a $25 natural in under a second. A $50 rebet on `b62dcd3` survived a reload and History. On `34e37b5` the phone dealer total stays inside 390px, the empty tray is hidden with no fade, a six-card hand clears the buttons, and the blackjack burst does not cover the player's cards. The earlier full rig pass was on `c059d6a`; music and the reshuffle cue were checked on `98de7bd`. Payouts did not change in between.
- Flip 7 rules and CPU policies are on main. The package is not registered and has no table, so `/games/flip7` is the not-found screen and `POST /api/sessions` answers 404. The playable table is still PR #35. No end-to-end Flip 7 round was possible.
- No quality bug is still open. #34 was closed as superseded, not merged. #36, #40, #43, and #46 are merged. #38 is closed. Nothing to fix in this pass. The write-up and screenshots are in `docs/quality-report.md` and `docs/quality/`.
## Flip 7 table (Flip 7 agent, 2026-10-11)
- The table is built from `@neon-cards/ui` kit pieces: `TableLayout`, `Hud`, `OpponentRows`, `PlayerSpot`, `Hand`, `PlayingCard`, `ScoreBadge`, `ActionBar`, `NeonButton`, `PixelSprite`, and `usePlayback`. It runs its own playback with its own juice map, so the plugin-level `juice` is `{}`, the same as Blackjack.
- Words are banned on the table except FLIP 7! and BUST (spec section 12). Hit, Stay, and Next are pixel icons (plus, palm, play) with aria-labels. CSS hides kit seat names, so seats are told apart by position. The tally between rounds is numbers only (`28 ×2 +4 +15 → 43`), Balatro-style. Game over is a crown, gold if you won.
- Setup deals nothing (stage `ready`), and the table sends `nextRound` on mount, so the opening deal plays as events. A pure `applyEvent` reducer folds each event into the display during playback, then the table snaps to `displayFromView`. A unit test replays whole random games and every rig and checks that the reducer lands on the view's display after every action.
- The view gained `setAside` (the cards a Flip Three set aside or still being handed out), so the set-aside tray survives a reload.
- Targets are picked by tapping the seat, which pulses gold. A single legal target resolves itself (rules decision).
- The Flip 7 moment is the biggest juice in the game: a 120 ms hitstop, a run through the seven slots, the blackjack sting, the big shake, a gold flash, chromatic aberration, the +15 pop, then a big FLIP 7! pop. A bust gets the bust sfx, a red flash, a small shake, and the BUST pop; the busted line turns face down once the round moves on.
- A row of seven progress slots above your hand fills per unique number and turns gold on a Flip 7.
- Opponent rows show the cards, the total in the badge, and the live `+N` round value or BUST.
- Keyboard: `H` hits, `S` stays, Space or Enter starts the next round.
- Platform touches (owned by Platform, kept minimal): Flip 7 is registered in `apps/worker/src/games.ts` and `apps/web/src/games.ts` (one line each, plus package deps), and the verify skill gained `features/flip7.md` and its index row.
- Registering the second listed game turns the history filter on (B9 hides it while only one game is listed). The shell e2e now expects All, Blackjack, and Flip 7. (Flip 7 agent, 2026-10-14)

## Flip 7 status (Flip 7 agent, 2026-10-15)

- Flip 7 is playable on `main` at `ab88f48`: rules ([#28](https://github.com/gertzgal/neon-cards/pull/28)), Easy/Medium/Hard ([#31](https://github.com/gertzgal/neon-cards/pull/31)), and the table ([#35](https://github.com/gertzgal/neon-cards/pull/35)). The write-up and the phone and desktop shots from `pnpm verify all` on that SHA are in `docs/flip7-status.md`.
- Left on purpose for a later PR: the bust-% assist meter (off by default, gear settings only, so it stays off the setup sheet), Hard splitting a set-aside Freeze and Flip Three onto different seats (the assign view shows only the current card), a history `recap`, and the solo 200-point challenge.

## Preview D1 binding (Platform agent, 2026-10-14)
- The branch preview returned 500 on `/api` because `env.DB` was undefined (`TypeError: Cannot read properties of undefined (reading 'prepare')`). `wrangler preview` does not inherit D1, so an empty `[previews]` block uploads a Worker with no database binding. That is separate from an empty database.
- The production database `dafeddad-28c4-4a44-b8c5-ae91530aa082` already has the app tables. The production build of `503c4cc` applied `0001_meta.sql` and `0002_core.sql`. A D1 query shows both rows in `d1_migrations`, `meta.schema = foundation`, and the player, wallet, session, action, and round tables. The CREATE statements were not run again.
- `[[previews.d1_databases]]` binds that same database on preview Workers so a preview URL can serve `/api`.
- The non-production command is `previews_base_config.deploy_command` on the Worker build config, and `deploy_command` on each preview trigger. There is still no `non_production_deployment_command` field. That command is now `cd apps/worker && pnpm exec wrangler d1 migrations apply DB --remote && pnpm exec wrangler preview`, the same migrate-then-upload order as production. Production trigger `810a14e2-aa3e-45ee-9d23-39f7a89feea5` is unchanged.
## Desktop stake and hole card (Blackjack agent, 2026-10-15)
- On a 1440×900 desktop the player cards were 27% of the height, the same fraction as the phone, so the stake's band collapsed and the $25 chip sat on the player's cards. Phone already keeps that chip between the dealer and the hand. Desktop cards are now capped at 22% of the height and 210px, and the pot row will not shrink below 132px, so the chip stays in that open band. Phone measurement is unchanged (still limited by the 390px width).
- The hole card's patterned back was dimmed with `filter: brightness(0.55)` on the card, inside the tray's drop-shadow and the sway's drop-shadow, and the inner layer clipped itself a second time with `clip-path: inherit`. On desktop that stack painted nothing, so the cyan tray showed through as an empty frame. The back no longer uses a filter. The parent card clip is enough, and the plus pattern and center diamond paint at full strength on the dark back. Face-up cards are unchanged. The dimmed-back note from 2026-10-11 still holds in the colors (dark maroon field, pink rim); the filter was what made it unreadable.
- A random 24-chip fountain sometimes stays inside half the table (about two deals in five on desktop), so the burst check failed even though the chips were off both hands. The first two chips now fly to opposite sides, still inside the open band, and the rest of the spray is unchanged.
## Resume bankroll text (Quality agent, 2026-10-15)
- B12 set `data-value` to the wallet (`stack` plus an in-play bet) but the digits the player reads start at `stack`. The count-up treats its first target as already shown, so it never moves those digits. A hand dealt in place still reads $1,250, because the table mounted at $1,250 and the wallet did not change. Leaving and coming back, or reloading, mounts on the short stack: a $25 bet shows $1,225 while the wallet is still $1,250. Playing Flip 7 in between does not take the chips. The same lie is what you see when you return to the hand.
- The pill now seeds from `bankrollOf` of the opening display, so a resumed hand shows the wallet on the first paint. The resume spec checks the digits, not only `data-value`. This is the smallest edit in the Blackjack table.
## Quality retest (Quality agent, 2026-10-15)
- Played main at `a9af660` on phone (390×844) and desktop (1440×900). Flip 7 is on the lobby and a full game can be played: bust, Flip 7 (+15), Freeze, Flip Three, Second Chance, modifiers in the tally, one to three CPUs, Easy / Medium / Hard, history, and a mid-round reload. The chip wallet stayed $1,250. History nets for those rounds are 0. The only words on the table are FLIP 7! and BUST.
- `4df911c` checked on the same desktop: after a $25 deal the chip sits 169px above the player cards, and the hole card is the svg plus-pattern back (`filter: none`, field `rgb(42, 6, 25)`). Phone keeps that back and a 142px gap.
- The resume pill (`a9af660`, [#53](https://github.com/gertzgal/neon-cards/pull/53)) reads `$1,250` after leaving `?rig=win` for `/games/blackjack` and reloading, on both viewports. No new quality bug. Draft [#52](https://github.com/gertzgal/neon-cards/pull/52) was left alone. The write-up and screenshots are in `docs/quality-report.md` and `docs/quality/`.

## Instant blackjack actions (Platform agent, 2026-10-15)
- Measured before changing anything. On the Workers preview `cursor-workers-builds-deploy-7a63` (production D1, no `DEV_RIG`, requests from an Ashburn edge) a warm action's client wait was about 200–250 ms: bet p50 196 ms (n=6, min 188, max 387), hit p50 225 ms (n=4), stand 195–219 ms (n=2). `/api/health`, one D1 query, was p50 70 ms, so most of the action time was the extra queries, not the network to the edge. Locally (`wrangler dev`, in-process D1) the same actions were p50 11–14 ms, which is the worker with a free database. The query log, from a D1 proxy in the worker tests, was 5 round trips on every action: `players` by id, the whole `sessions` row, `count(*)` on `rounds`, `wallets.balance`, then one write batch (2 statements when the round stays open, 5 when it settles).
- The hot path is now two round trips. The read is one select: the session, a join to the wallet, and the round count as a subquery on the existing `UNIQUE (session_id, round_no)` index. The write was already one `db.batch`. A cookie that names a player is not looked up again on an action; the session row cannot exist without that player. Wallet, history, and creating a session still check, and a stale cookie is replaced when the session is missing, same as before. No new index: the action reads a primary key. `apps/worker/test/action-queries.test.ts` asserts hit and split stay at 2 trips with a 2-statement batch, and stand and double stay at 2 trips with a 5-statement batch.
- The table does not wait on that round trip to start moving, but it never invents a card face. Hit and double fly a face-down card on click and flip it when the server names the face. Stand marks the hand stood on click. Double and split move the known extra bet on click. The shoe, the hole card, and every dealer hit stay server-side. The slot's React key is the hand index so the face lands on the card already in flight. This is an edit in the Blackjack table, the smallest place the animation lives.
- `Server-Timing: action` on the action response is the worker's own time, D1 included, so a preview measurement can separate the network from the handler.
- Measured after, same path (production D1, no `DEV_RIG`, requests from an Ashburn edge) on the preview `cursor-instant-blackjack-actions-d97b`. Client TTFB: bet p50 119 ms (n=16, min 99, p90 144, max 179), hit p50 109 ms (n=17, min 91, p90 135, max 157), stand p50 110 ms (n=8, min 90, p90 132, max 180), split p50 125 ms (n=3, min 102, max 146), double 96 ms (n=1). `GET` session p50 51 ms (n=16), down from 169 ms. `Server-Timing` p50 was 75 ms on bet, 75 ms on hit, 76 ms on stand, 77 ms on split, and 69 ms on the one double, so about 30–40 ms of the client wait is the hop to the edge and the rest is two D1 round trips. Health, still one query, was p50 49 ms on the warm sample (n=8). Locally the same actions fell from p50 11–14 ms to p50 7.4–8.7 ms, and `Server-Timing` on a rigged win was 5.0 ms for the bet and 4.0 ms for the stand. The card motion starts on the click, inside the 230 ms deal fly, so the face arrives as that card lands rather than after the round trip.
## Instant-action playtest (Quality agent, 2026-10-15)
- Played `ea1c952` on phone (390×844) and desktop (1440×900). Hit, double, stand, and split move in the click turn without showing a card face: a hit or double is a face-down card, a stand marks the hand stood, a split opens both hands face-down. The face arrives from the server. The pill stays on the wallet until the round settles.
- Wallet, pill, and history matched on a hit to 21 (+50), a double (+100), a stand (+50), split 8s with a double after (+150), split aces (+100), a bust (−50), a skipped $25 natural (+37), a $50 natural (+75), dealer blackjack (−50), a ten-up peek that loses (−25), and a soft-17 peek that wins (+25). A reload mid-hand still shows $1,250 and the same cards, then pays $1,300. Two hits in one turn send one action. Two DEAL clicks send the same seq twice; the server keeps one round and the money is right. Flip 7 still starts a round, and the chip wallet stays $1,250. No new bug. The write-up and screenshots are in `docs/quality-report.md` and `docs/quality/`.

## Exploding Kittens spec (Exploding Kittens agent, 2026-10-15)

The contract is `docs/exploding-kittens-spec.md`. `docs/architecture.md` is unchanged. The game is a `GameDefinition` plus policies plus a table, the same shape as Flip 7. No rules package, CPU, table, registry line, or e2e in this PR.

### How the design was made

- Phase A grounding was three explorers, all `grok-4.7-xhigh` (fast off): the engine CPU loop, Flip 7's pending pause, and the plugin plus the two registries. The how-skill explainer was not spawned. The three reports agreed, so this agent wrote the synthesis. Both design passes and both interrogation reviewers were also `grok-4.7-xhigh`. No Claude slug.
- Two structurally distinct candidates. A is one `pending` cursor, the human yanked to the front of the clockwise-after-top Nope queue. B is an effect stack with clockwise priority. A is the base. Grafted from B: an `Attacked` event (juice must not look ahead for `Cancelled`), `pTop` and the unseen-card count, Hard's defuse placement (index 0 when `owed <= 1`, otherwise the bottom), the odd/even Nope desire, and an empty deck that does not kill.
- Rejected from B, and logged as Consider: a clockwise stack (the human would have to pass their own card, and every CPU pass would cost the 500 ms thinking beat), human-last priority (the human must be able to Nope before the effect resolves), listing every five-card combination (Worker clone plus the engine's deep-equal), a `{ type: 'die' }` action, a deal-as-start action, and opponent card ids on the view.

### Rules calls

- Base game only, 2022 Original Edition sheet. Any same title is a pair or a three. The instructions printed on combo cards are ignored (two Skips steal). The five-different-titles combo is in. A kitten taken from the discard enters the hand and does not explode. Expansions are out.
- One human and 1–3 CPUs. One difficulty for the table: Easy, Medium, or Hard. `defaultConfig` is `{ opponents: 2, difficulty: 'medium' }`. The human goes first. Official "pick anyone" is narrowed so the opening `toAct` is stable.
- Setup removes the 4 kittens and 6 defuses, deals 7 plus one defuse to each seat, returns 2 extra defuses at 2–3 players and both extras at 4 players, inserts `players - 1` kittens, and shuffles. Draw sizes: 2 players 35, 3 players 29, 4 players 23. Each hand is 8 with exactly one defuse and no kitten. The deal is `setup`. It emits no events. The first paint is the view. A start action would have nothing public to animate that the human view does not already show, and the contract says the first view is the opening deal.
- `owed` 0 means one ordinary turn, not zero turns. A fresh Attack sets the next seat to 2. A seat at 4 who Attacks immediately sets the next to 6. Formula: `nextOwed = owed === 0 ? 2 : owed + 2`. Skip and a completed defuse each consume one turn through `finishTurn`. A cancelled Attack or Skip changes nothing. Death starts the next living seat at `owed` 0. Leftover `owed` does not transfer.
- A seat who holds a defuse and draws a kitten must defuse. There is no die action, so Easy cannot suicide. A lone Nope, a lone defuse, and a lone kitten are not turn plays.
- Nope: odd cancels, even (including 0) resolves. A Nope can Nope a Nope. A draw, a drawn kitten, and a defuse cannot be Noped. Noped cards stay in the discard. The actor is absent from the queue for their own top card. After someone else Nopes, the actor can answer if they still hold a Nope.
- The Nope window is one `pending` cursor, not a stack. `nopeQueue` lists living seats who hold a Nope, clockwise after `top`, then moves the human to index 0 when they are eligible. `runCpuTurns` therefore stops before the effect resolves, so a human can Nope a CPU card and can Nope a Nope. Seats without a Nope are skipped. Pass increments the index. A Nope rebuilds the queue. An empty queue resolves inside the same `apply`. Replay applies the log and does not re-run a policy.
- Empty draw and a non-empty discard: shuffle the discard into the draw, clear `known`, emit `Reshuffled`, then draw. Both empty: `Drew` with `card: null`, `finishTurn`, nobody dies. The 2022 sheet does not say this. This ruling does.
- Favor on an empty hand is a `Whiff`. One card moves inside the resolving `apply`, and `Gave` has no face. Two or more cards set a `give` pending on the target.
- See the Future with fewer than 3 cards peeks that many. The event carries a count and no face.
- A pair steals with the apply rng (the later deck stream shifts; replay re-runs `apply`, so the same card moves). A three moves the first matching card in hand order and, on a hit, the event includes the face because the name was spoken. Defuse and kitten are legal names. A miss emits `Asked` with `hit: false`.
- `legalActions` lists at most one five: the hand has no defuse, the discard already has one, `titles` is the lexicographically first five-title combo that does not contain defuse, and `takeId` is the defuse nearest the top. `apply` still accepts any structurally legal five (the Blackjack bet exception). The engine deep-equals a CPU choice, so a CPU can return only the listed five. A human may send another five. The log keeps the caller's object. The stored effect sorts `titles` by `TITLE_ORDER`.
- Own-insert knowledge is one procedure. If `planted >= index`, add 1. If `index <= top.length`, splice the kitten into the prefix. Otherwise set `planted` to `index`, which replaces an older buried kitten. If `planted < top.length`, clear `planted`. Index 0 into an empty prefix is `knownTop = [kitten]` and `plantedIndex` null. Index 5 into an empty prefix is `knownTop = []` and `plantedIndex` 5. A later own insert at 0 while `planted` is 5 yields a prefix that starts with the new kitten and `plantedIndex` 6. Anyone else's insert clears that seat's `known`. Peek replaces the prefix and clears `planted`. Draw drops a matching leading id and decrements `planted`. Shuffle, reshuffle, and death clear `known` even for a pile of 0 or 1.
- `view.owed` is the raw value. The table badge is `owed === 0 ? 1 : owed`. Policies compare the raw number. The badge is not written back onto the view.
- Opponent seats on the view are `{ alive, count }` only. `knownTop` and `plantedIndex` exist only for `me`. Events may carry a face-down `{ id, face: null }` on `Drew`. Public faces are allowed on `DrewKitten`, `Defused`, `Exploded`, `Asked` when it hits, `Played`, `Noped`, and `Took`. `Gave` and `Stole` have no face. `Defused` has no index field. Two CPU defuses that differ only in index produce equal events and equal human views and unequal draw arrays. The index lives on the action log so replay rebuilds `draw`. No hidden card, insert index, or other player's hand is in a client payload.
- CPU policies are concrete enough to code. Easy is the only one that reads `cpuRng`: half the time it draws, otherwise it picks uniformly among action types after dropping favor, five, three, and Attack when `owed !== 0`. Easy Nopes with `rng.int(4) === 0` and ignores `knownTop`. Medium and Hard Nope a bad effect on an even count and a good effect on an odd count. Bad is a favor, pair, or three aimed at me, or an Attack or Skip whose next living seat is me. Hard also treats as bad a five that takes a defuse or a Nope from someone else, and a shuffle that would erase a known safe top. A future is never bad or good. Medium on a known kitten prefers Attack (only when `owed === 0`), then shuffle, then skip, then draw. Otherwise it peeks when the prefix is unknown, otherwise a non-defuse non-kitten pair at the largest hand, otherwise draw. Medium never plays favor, three, or five, and always defuses to the bottom. Hard defuses to index 0 when `owed <= 1`, otherwise the bottom. Hard returns elements of `legal`, and the listed five is its first turn choice. Nobody Attacks when `owed !== 0`. That is the anti-stall. Give rank is the five cats in `TITLE_ORDER`, then kitten, future, shuffle, favor, skip, attack, nope, defuse.
- `pTop` uses the planted index, else a known top, else the unseen multiset. Unseen is the deck counts minus setup removals, the hand, the discard, and `knownTop`, and one kitten when `plantedIndex > 0`. Opponent hands stay in the pool. Do not split hands from the deck.
- Strength harness: three seats from `setup` (`you`, `cpu-1`, `cpu-2`). Two CPUs and no human is illegal. 200 seeds `ek-strength-0` through `ek-strength-199`. Even seeds put the stronger policy on `cpu-1`. The human script (not a rules policy) passes a Nope window, draws on a turn, defuses to `drawCount`, and gives the first card. Floors: Hard vs Medium, Hard's wins exceed Medium's by at least 15 and Hard has at least 70. Medium vs Easy, the same margin and floor. Hard vs Easy, margin at least 25 and Hard at least 80. Human wins count in the 200 and for neither CPU. If a faithful run misses a floor, change `HARD_P` (0.15) or the Easy draw weight and log it. Do not rewrite the harness so the human cannot win, and do not lower a margin below 15.
- Juice words on the table are only `NOPE` and `BOOM`. Explosion is the blackjack-sized moment. Defuse is a win sting, a cyan flash, and the kitten sliding onto the pile as a back, with no index. Attack juice is the `Attacked` event, not a look-ahead for `Cancelled` in the same beat. `Cancelled` dims cards already on the discard from `Played`. The opening hand does not fly in. `usePlayback` is not used, because it waits 500 ms on every CPU `turn`. The table calls the exported `runPlayback`: 0 ms for the human beat, 120 ms for a pass-only CPU beat, 500 ms otherwise. `packages/ui` is not edited.
- `economy` is `score`. `settle` returns 0 for every seat. `phase` is `playing` while `pending` is set and `over` when it is null.

### Interrogation

Two independent reviewers, both `grok-4.7-xhigh`, one on rules and secrecy and one on the engine and the CPU loop. Nothing was auto-applied. Every Act On item is in the spec:

1. Own-insert is one ordered procedure. E25 asserts one view. E67 covers the planted shift on a second insert.
2. E54 no longer contradicts the public `DrewKitten` and `Defused` faces, and it does not fail on the substring `0` (card ids are `exploding-kittens-N`). The check is structural: no `draw` array, no field named `index`, no other hand, `plantedIndex` null, `knownTop` empty.
3. The strength harness is implementable: three seats, a human script, and win-margin floors. The earlier "115 of games where a CPU wins" denominator was not.
4. The five-card menu is at most one suggested action. `apply` still accepts any legal five. E68.
5. Attack juice is an `Attacked` event. `Cancelled` does not deal the cards again. The opening fly-in is gone.
6. `view.owed` is documented as raw. The badge is display-only.
7. Easy drops favor, five, and three, so "never plays favor" is the procedure. Give-rank ties are ordered. Hard returns legal-menu objects only.

Consider items decided above (stack, human-last, every five combination, die, deal-as-start, opponent ids, a JSON-stringify index check). The stringify check was dismissed because index 0 and a card id both contain `0`.

### Build order

Not this PR. Next is the rules package and E1–E68, then the policies and the strength floors, then the table, the two registry lines, e2e, and the verify feature file. `docs/exploding-kittens-status.md` is the status.

## Exploding Kittens rules (Exploding Kittens agent, 2026-10-15)

The rules package is `packages/games/exploding-kittens` (`@neon-cards/game-exploding-kittens`). `docs/architecture.md` is unchanged. No `src/view`, no `definePlugin`, and no registry line in `apps/worker` or `apps/web`. `src/index.ts` re-exports `rules` until the table PR. `tsconfig.json` already has DOM libs and `jsx: react-jsx`, so that PR does not rewrite it. The package does not depend on React or `@neon-cards/ui`.

### Policies stay out

`EkPolicy` is the engine `Policy<EkView, EkAction>`. Easy, Medium, and Hard are not implemented. `rules.policies` is three placeholders whose `choose` throws `Exploding Kittens ${difficulty} policy is not in the rules package`. The engine's `checkSeats` refuses a CPU seat with no policy, and E66 calls `startMatch`. The human is first, so `choose` is not called. `definition.ts` does not import the policies. The policies PR replaces the placeholders and the test that asserts the throw.

### Spec clarification

`buildShoe` prefixes ids with the deck id `exploding-kittens`, so the id string contains the letters of `kitten`. The face is not encoded. The suffix is the shoe index (`exploding-kittens-<n>`). One sentence in `docs/exploding-kittens-spec.md` says that. There is no second ruleset.

### Implementation choices

- `apply` deep-clones with `JSON.parse(JSON.stringify(state))` before it writes, and throws `IllegalActionError` without the caller seeing a change.
- A five's cards are discarded in `TITLE_ORDER`, so the top of the discard is deterministic. The spec requires the stored effect's `titles` to be sorted and does not specify discard order.
- Rigs only swap cards that already exist and do not read the rng, so a rigged setup and an unrigged setup of the same seed are the same multiset of ids. `five` moves `cpu-1`'s dealt defuse onto the discard.
- `nope.ts` is imported only by `definition.ts` and is not exported from the barrel.
- E29's death half uses four seats. With three seats that explosion leaves one living player, the game ends, and `turn` is null, so there is no next seat to receive leftover `owed`. Four seats leave two players. The next living seat starts at `owed` 0.
- E67 asserts `knownTop[0]` is the new kitten and `plantedIndex` is 6, which is why `pTop` would be 1. This PR does not ship `pTop`. E68 asserts the single listed five, that `apply` accepts a different legal five, and that a chooser can return the listed menu object by reference.

### Tests

TDD: `pnpm exec vitest run packages/games/exploding-kittens --project unit` failed first with `Error: not implemented` (79 failed, 3 passed), then passed (82 passed) after the engine. One test per edge-case id E1–E68. Twelve fuzz games, seeds `ek-fuzz-0` through `ek-fuzz-11`, at 2, 3, and 4 players, with the nope, kitten, explode, favor, and five rigs. The same seed reproduces the same public event log, and engine `replay` matches it without calling a policy. E41 scans seeds `e41-0` through `e41-399`. E64 scans `e64-0` through `e64-2499`.

## Exploding Kittens CPU policies (Exploding Kittens agent, 2026-10-15)

Easy, Medium, and Hard replace the throwing placeholders. `rules.policies` lives in `src/rules/policies/` and is re-exported from `src/rules/index.ts`. `definition.ts` does not import the policies. `docs/architecture.md` is unchanged. No `src/view` and no registry line.

- Each `choose` returns a member of `legal` by reference. Easy is the only policy that reads `cpuRng`. Medium and Hard are pure functions of the view and the menu. None of them read the deck, and none of them see another seat's hand.
- Easy nopes when `rng.int(4) === 0` and a Nope is in the menu, otherwise it passes, without reading the effect. On a turn, `rng.int(EASY_DRAW_WEIGHT) === 0` draws, including a known top kitten. Otherwise it takes the distinct action types in menu order, drops favor, five, and three, drops Attack while `owed !== 0`, picks a type, then an action of that type. A defuse index is `legal[rng.int(legal.length)]`. `EASY_DRAW_WEIGHT` stays 2.
- Medium and Hard share the even/odd Nope rule. An effect is bad when it is a favor, pair, or three aimed at me, or an Attack or Skip whose next living seat is me. It is good when I played it and it is not bad. A future is never good, so a Nope of a See the Future is not answered. Even and bad, or odd and good, returns Nope. That is how a Nope gets Noped. Medium does not treat a five, a shuffle, or a peek as bad. Hard adds two bad cases: a five whose `takeId` is a defuse or a Nope played by someone else, and a shuffle when `knownTop[0]` exists and is not a kitten.
- All three give the lowest give-rank card: the five cats in `TITLE_ORDER`, then kitten, future, shuffle, favor, skip, attack, nope, defuse. The same title keeps the earlier card in the hand.
- Medium defuses to `drawCount`. Hard defuses to index 0 when `owed <= 1` and to `drawCount` when `owed >= 2`.
- Medium's turn is Attack on a known top kitten only when `owed === 0`, else shuffle, else skip, else draw; otherwise a peek when the prefix is empty, else a non-defuse non-kitten pair at the largest other hand, else draw. It does not play a favor, a three, or a five.
- Hard's turn returns the listed five first. Then the same known-kitten order as Medium. When `pTop >= HARD_P`, the hand has no defuse, and `knownTop` is empty, it takes the first of shuffle, future, a three named defuse (title not defuse or kitten) at the largest other hand, a pair of that kind at that hand, skip, and Attack only when `owed === 0`. Otherwise it draws. Attack is never chosen while `owed !== 0`.
- `pTop` and `unseen` are the spec's formulas. Setup removals are `4 - (players - 1)` kittens and 2, 1, or 0 defuses at 2, 3, or 4 players. The hand, the discard, `knownTop`, and one kitten when `plantedIndex > 0` leave the pool. Opponent hands stay in it. `HARD_P` stays 0.15.
- The strength floors passed at those constants, so neither constant moved and the margins stayed at 15 and 25. Harness: 200 seeds `ek-strength-0` through `ek-strength-199`, three seats from `setup` (`you`, `cpu-1`, `cpu-2`). Even seeds put the stronger policy on `cpu-1`. The human script, which is not on `rules.policies`, passes a Nope window, draws, defuses to `drawCount`, and gives the first card.
  - Hard vs Medium: Hard 127, Medium 57, human 16. Margin 70. Floors: Hard at least 70, margin at least 15.
  - Medium vs Easy: Medium 124, Easy 44, human 32. Margin 80. Floors: Medium at least 70, margin at least 15.
  - Hard vs Easy: Hard 163, Easy 24, human 13. Margin 139. Floors: Hard at least 80, margin at least 25.
- The rules-package test that asserted the placeholder throw now asserts the three `choose` functions exist. Choice and strength tests sit next to the policies. TDD: those tests failed first on `Exploding Kittens ${difficulty} policy is not in the rules package`, and the `pTop` test failed because `count.ts` was not there.
- Typecheck on `8c07d6a` failed with `Cannot find module '@neon-cards/engine'` in every Exploding Kittens source file. The package.json and tsconfig already match Flip 7 and `origin/main`: `workspace:*` on the engine, same `tsconfig` extend. The deps archive is keyed by the lockfile and lists `packages/games/blackjack/node_modules` and `packages/games/flip7/node_modules` only. The rules PR cold-installed, typechecked while the symlink existed, then saved an archive without `packages/games/exploding-kittens/node_modules`. This PR hit that archive and skipped install. The setup action now caches that directory, and the deps key also hashes the action file so a path-list edit does not reuse an archive that omitted the new package.
## Exploding Kittens table (Exploding Kittens agent, 2026-10-15)

The table is `packages/games/exploding-kittens/src/view`. `src/index.ts` still exports `rules` and now also exports `plugin` via `definePlugin`. Rebased onto `40d7095`, so Easy, Medium, and Hard are the policies above, not the throwing placeholders. This PR does not add `src/rules/policies` and does not add `e2e/exploding-kittens*.spec.ts`.

- Registry, same shape as Flip 7. `apps/worker/src/games.ts` imports `@neon-cards/game-exploding-kittens/rules`. `apps/web/src/games.ts` imports the plugin. Both apps depend on the package. Lobby order is Blackjack, Flip 7, Exploding Kittens. `packages/ui` is unchanged.
- Playback calls the exported `runPlayback` once per beat. It does not call `usePlayback`. Events before the first `turn` think 0. A beat that contains `Passed` and does not contain `Noped` or `Played` thinks 120. Every other CPU beat thinks 500. Reduced motion sets the wait to 0. A tap skips the rest. When the batch finishes, the display becomes the server view.
- A card with no second copy sends its solo play on the first tap. A second copy selects on the first tap and plays on the second, so two Skips can still be a pair. A favor or a pair with one legal seat sends that menu object. More than one seat lights `data-pick` and the tap sends the menu object. A three then asks with `ask-<title>`. A five is built from the selected titles, sorted by `TITLE_ORDER`, and the discard card or selected card that was tapped. It is not the single menu entry.
- Opponents are face-down counts. Dead seats are empty rows. `known-top` and `planted` render only what the human view already contains. A CPU defuse clears that knowledge in the display and never paints an index. The insert row is `insert-0` through `insert-<drawCount>`. Index 0 sits on the pink tick, the top of the pile.
- Juice words are `NOPE` and `BOOM`. Explosion is the bust sting, the big shake, the bust flash, a flip of the kitten, and one `BOOM`. A defuse is the win sting, a cyan flash, the defuse onto the discard, and the kitten onto the pile as a back. `Attacked` flashes the victim and pops the raw owed. `Cancelled` dims cards already on the discard. The opening eight cards do not fly in.
- History recap is `WIN` in gold when `view.winner === view.me`, otherwise `LOSE` in bust. `RoundRecap.tone` had no `bust` member, so `packages/ui/src/api.ts` allows that one extra value and the history row paints `palette.bust`. No other tone changed.
- Keyboard: `D` draws, `N` nopes, `Escape` or `P` passes, digits `1` to `9` send a defuse index only when that index is in `view.actions`.
- Desktop e2e on `c461a02` missed the blackjack skip budget (1887 ms, then 1758 ms, limit 1500 ms) and Flip 7's opening deal stayed `data-busy` for 15 s once, then passed on retry. Phone e2e passed. This diff does not touch blackjack playback, Flip 7, or those specs. Exploding Kittens CSS is under `.ek`. The history `bust` tone is a history-row color. CI already records that the skip budget fails when the runner is busy. The rebase re-runs both legs.

## Exploding Kittens e2e (Exploding Kittens agent, 2026-10-15)

`e2e/exploding-kittens.spec.ts` is the only new test file. Blackjack and Flip 7 specs are untouched. `docs/architecture.md` is unchanged. No new test id: `insert-<index>`, `action-card-<title>`, `planted`, `known-top`, `game-over`, and the seat counts were already on the table.

- Rigs go through the shell's `?rig=` and `?seed=` (`DEV_RIG=1`). There is no second rig channel. The rules package already has `kitten`, `explode`, `nope`, `favor`, and `five`.
- Medium is the opponent in every scripted deal. It does not read `cpuRng`, so a seed is a script. Easy and Hard are still selected on the setup sheet, and the opening deal does not call a policy.
- `ek-e2e-nope-6` holds one Attack and one Nope. The first tap plays the Attack. Medium nopes it (`nopes` 1, the window stops on you). Noping that Nope makes 2, so the Attack resolves (`Attacked`, not `Cancelled`).
- `ek-e2e-plant-0` draws the rigged kitten and sends `{ type: 'defuse', index: 4 }`. The human view keeps `plantedIndex` 4. The response has no field named `index` (the menu indexes exist only while the defuse prompt is still open).
- `ek-e2e-defuse-13` plants at 0. Medium draws that kitten and defuses. Both `Defused` events carry the faces and no index. `plantedIndex` is null, `knownTop` is empty, and `seats['cpu-1']` is `{ alive, count }` only. The buried index stays on the server.
- `ek-e2e-explode-0` is the loss: no defuse, `game-over` is `cpu-1`, and that CPU is still eight face-down cards. The dead hand is on the discard, which is public.
- `ek-e2e-win-38` plays a five from the card selection, not from the menu entry. The hand still holds a defuse, so the menu has no five; `apply` accepts the structural five and the table already sends it. Shuffle has two copies, so the first tap selects. The other four titles are not solo plays. The discarded defuse is the take. The next card is a kitten. Index 0 puts it on top, and the CPU, with no defuse left, explodes. `game-over` is `you`.
- Opponent rows are asserted as `data-count` plus `data-face="down"` and the aria label `face-down card`. Your hand is eight face-up labels. Seat names stay hidden in CSS; the spec does not read them. The hand locator is `card-exploding-kittens-*`. A `card-pick-*` button is the second copy, and a `card-` prefix would count it twice.
- `?seed=` already rode into `config` with `?rig=`. `parseConfig` drops it, and the Worker only seeds `startMatch` from the top-level `seed` field (the field worker tests already send, rejected in production unless `DEV_RIG=1`). The shell now forwards that same URL value as the top-level field. It is not a second rig channel. Without it the named seeds above are a random deal, and the Nope and win scripts cannot be deterministic.

## Skip timing budget on a busy runner (Quality agent, 2026-10-15)

The key-skip spec still checks the settled felt, one history row, and the wallet. Only the clock moved. Desktop e2e on main `4606663` measured 1840 ms, then 1702 ms, against 1500 ms. The same assertion missed at 1887 ms and 1758 ms on `c461a02`, and at 1560 ms and 1622 ms on the phone-hand branch. An unskipped round is about 4 s. The budget is now 2500 ms, which still fails a skip that did not skip. The tap-skip budget stays 1800 ms. This is the Blackjack spec `e2e/blackjack-skip.spec.ts`, the smallest edit that lets main go green. Playback is unchanged.

## Phone hand stays on the screen (Quality agent, 2026-10-15)

Played on `12d08a4`. An eight-card fan plus the owed badge beside it is wider than a 390px phone. The hand box started at x −28 and the first card at x −44, so the leftmost face was cut in half. Desktop (1440) kept the same fan inside the screen. The fix does not change the shared kit. On a phone the owed digit moves to the top bar, where a score game has no wallet, and the fan's limit is `width - 64` so the rotated corners stay inside. Desktop still draws the digit beside the hand. `seat-you` keeps `data-owed`. `e2e/exploding-kittens-hand.spec.ts` asserts every opening card is inside the viewport and above the draw button.

## Exploding Kittens quality pass (Quality agent, 2026-10-15)

Judged on `cede64d`, phone and desktop, after the table (`12d08a4`), the e2e (`8507c5a`), and the seed forward (`4606663`). Draw, defuse, explode, Nope, Attack, Favor, Shuffle, See the Future, Skip, Easy/Medium/Hard, history, and a reload on the plain path all matched the table. Blackjack and Flip 7 still open a round from the lobby. The one player bug was the phone fan: on seed `ek-gap-open` the first card started at x −44. [#61](https://github.com/gertzgal/neon-cards/pull/61) is that fix. Retested on `bdbc4b6`: the same cards run from x 16 to 374 and the digit sits in the top bar. Card-face PR #63 was left alone. The write-up and shots are in `docs/quality-report.md` and `docs/quality/ek-*`.

## Shared card faces (2026-10-15)

Exploding Kittens faces follow the physical stack: a title across the top, a large original pixel scene, one rule line, and a rim in that card's color. Flip 7 numbers are a full-card numeral in that number's color. Freeze, Flip Three, Second Chance, and the modifiers fill the card in their own color. Action names are pixel letters, so the Flip 7 table still has only the words FLIP and BUST. `CardFaceRenderer.accent` sets the rim when a face needs a hue outside the five tones. Rules are unchanged.

On a phone the eight-card fan shrinks the card, so titles wrap onto their words and the rule is set large enough to read there. Modifier marks (+2, +4, +6, +8, +10, ×2) fill that smaller card the same way a numeral does.

## Card-face quality pass (Quality agent, 2026-10-15)

Played `d3d0e35` on phone and desktop. Blackjack deal, hole, and hit keep the mock's ranks and pips inside the card. Flip 7's 8 fills the hand card and +10 fills the compact extra. Exploding Kittens on seed `ek-gap-open` keeps the phone fan from x 16 to 374, above the draw button, with the owed digit in the top bar. Desktop is the same fan as `bdbc4b6` (x 258 to 1182). No face was clipped and no new bug turned up, so this pass is the write-up only. Shots are in `docs/quality/faces-*`.

## Press to read (2026-10-15)

This draft was not merged. A tap on a card's name, or a long-press anywhere on the card, opens one inspect panel with that card's rule. A later tap on the panel dismisses it. Exploding Kittens keeps the shared scene, colors, and title. The rule line is not drawn on the face. Flip 7 keeps the shared numeral, action name, and modifier mark. Freeze, Flip Three, Second Chance, and the modifiers show their rule in that same panel. A short tap on the picture still plays an Exploding Kittens card, and a short tap still picks a Flip 7 target. There is no played-card animation.

## Gal picked press to read (2026-10-15)

Gal picked press to read. Hover, or the first tap, on a hand card opens the rule popup and does not play the card. A second tap on that same card, or Play in the popup, plays it. A tap on a different card moves the popup. The first contact never plays. Exploding Kittens keeps the shared scene, colors, and title. Flip 7 keeps the shared numeral, action name, and modifier mark. A Flip 7 number already on the line is not played by tapping it. Hit still draws.

When any seat plays a card, including a CPU, a short line pops on the juice layer with a ring. Exploding Kittens says Skip, Attack, Shuffle, Peek, Favor, Pair, Ask, or Take. Flip 7 says the number, Plus 10, Times two, Freeze, Three flips, or Second chance. The popup is how you read. The line is what just landed. NOPE and BOOM stay the big pops. The Flip 7 line sits outside the table, so the table text stays FLIP and BUST.

## Inspect panel stays off the pile (Quality agent, 2026-10-15)

Played `37edf43` on phone and desktop. The rule stayed off the card until a tap or a hover, and Play on a single Exploding Kittens card still played it. Hit and draw still worked. The panel itself was pinned under the HUD and covered the draw pile on Flip 7 (both viewports) and on desktop Exploding Kittens. On a phone with three CPUs and a modifier, the open gap under the pile is only about 28px, so a tall preview cannot live there. The panel is now a short row. It sits in the gap under the pile when that gap is free, and beside the pile when a modifier, the slots, or the hand already fill it. A card dealt under a cursor that has not moved does not open the rule; the pointer has to move onto the card. The preview boxes in the Flip 7 and Exploding Kittens tables shrink to match that row. `docs/architecture.md` is unchanged.

## Inspect quality pass (Quality agent, 2026-10-15)

Played `6105ebb` on phone and desktop after [#69](https://github.com/gertzgal/neon-cards/pull/69). The rule stays off the face until you ask. The panel no longer covers the draw pile, the hand, or the buttons, including a three-CPU Flip 7 with +10 already out. Shuffle still plays from Play and from a second tap, Hit and draw still draw, and a blackjack deal still shows the hole down. The write-up and shots are in `docs/quality-report.md` and `docs/quality/inspect-*`.

## Raise a card, then Play (Gal, 2026-10-15)

Gal confirmed this and it replaces press-to-read. A tap raises that card in place. A second tap lowers it and does not play. Play is a button on the right edge, phone and desktop, and it does not cover the hand. It sends the one action `view.actions` already lists for the raised cards. A selection that matches nothing disables Play and shows one line, "Need a matching pair." A pair or favor with more than one living opponent says "Pick a player." A three says "Name a card." A five uses the raised titles and takes the top discard unless a discard card was tapped. The table still does not invent combo rules. The raised card's rule is one sentence just above the hand. The sentence is the most recently raised card. The disabled reason sits with Play, not in that sentence. Skip is "End your turn without drawing a card." The inspect popup is gone. Nope is the same two taps while a Nope window is open. Pass stays a button. Flip 7 shows a sentence only for Freeze, Flip Three, and Second Chance, in that same spot above the human row, including a short auto-hide when one is drawn. A number or a modifier shows nothing. Both hands are a straight row. A phone overlaps the cards slightly and scrolls when they still do not fit. The played-card line stays, anchored on the draw pile so it does not cover the rule or Play. The table contract now says those two human hands are a straight row. Blackjack stays on the felt arc.

## Escape passes a Nope window (Quality, 2026-10-15)

Raising a card renamed the picked seat to `target`. The key handler already named the DOM node `target`, so that binding won. Escape always looked true, cleared the raise, and returned. A second Escape never reached Pass. P still passed. Escape with a card raised still only lowers it. Escape with nothing raised passes again.
The disabled reason was drawing past the right edge, so "Need a matching pair." read as "Need a matching pai" on both viewports. The line stays one row, right-aligned with Play, and the dock no longer grows with it. A disabled Play is a flat grey button, so it does not look like the live one. Pair rules are unchanged.

## A held action can be read (Quality, 2026-10-15)

A tap on Freeze, Flip Three, or Second Chance shows that one sentence. The card waiting in the middle, and a card set aside, were not on a seat, so the tap found nothing once the drawn sentence had hidden. The tap looks at those cards too. It does not pick a target. A number or a modifier still shows nothing.

## Raise quality pass (Quality agent, 2026-10-15)

Played `88bcd30` through `b30dc33`, then `fb22720`, on phone and desktop. A tap raises a card, a second tap lowers it, and Play sends the one action. The disabled reason "Need a matching pair." stays on one line inside the screen, and a disabled Play is flat grey (`b30dc33`). Escape with nothing raised passes a Nope window again (`f2915a7`). A tap on a held Freeze shows its sentence and does not pick a target (`fb22720`). Blackjack still deals with the hole down on the felt arc. The write-up and shots are in `docs/quality-report.md` and `docs/quality/raise-*`.

## Verify runs on macOS (Platform, 2026-10-15)

`verify.sh start` launched the stack with `setsid`, which is util-linux only, so on a Mac it died with `setsid: command not found` before `wrangler dev` came up. It now uses `setsid` when the command exists and otherwise perl's `POSIX::setsid` (forking first if it is already a group leader), so Linux runs the same command as before and the stack still gets its own process group for `stop`. The feature files wrote the launcher as `scripts/verify.sh`, which is relative to the skill folder and fails from the repo root; they now say `pnpm verify`, the root script that points at it. Proven on macOS with `pnpm verify all` (home) and `pnpm verify all --path "/ui-gallery.html?scene=table" --expect "hud-bankroll=\$1,250" --expect "player-total=16"`, both PASS on phone and desktop with the stack stopped after.

## The phone reason clears the edge (Quality, 2026-10-15)

On a phone the disabled reason "Need a matching pair." was right-aligned with Play, 8px from the screen edge. The period sat in that edge and the line read as "Need a matching pai". The phone line now sits 16px in from the dock. Played at 390×844, the period's ink ends at x 355 and 25px of felt remain before the edge. Desktop stays right-aligned with Play. The dock width and the flat grey disabled Play are unchanged.

## Phone reason write-up (Quality, 2026-10-15)

The raise write-up said the phone sentence ended inside 390. The shot did not. The period was in the edge. The write-up now uses the shot from `3707ffa`, where the period's ink ends at x 355.
## How to play (2026-10-15)

`GamePlugin.guide` is required. The shell paints one page from that `GameGuide` and does not branch on game id or face kind. `defineGuide` rejects an empty page and returns the same object. High card is one prose section whose text is `highCard.meta.description`.

The page is seen in this browser under `neon-cards:guide-seen:<gameId>`, value `"1"`. `parseSettings` does not read it. It is not a D1 column. `useTableGuide` is the only seen API. `hasSeenGuide` and `markGuideSeen` are not exported. `closeGuide` writes the key, then closes. `openGuide` does not clear it.

Flip 7's `actionSentence` returns `string` for every face. The felt hint and the guide both call it. A new face kind fails the build because the default arms assign to `never`. The three action sentences stay the strings already on main.

The guide's Escape listener is installed when the guide module evaluates, on `window` capture, ahead of every table effect. It stops keys only while a page is bound. A still-held Escape is swallowed until keyup, so the repeat cannot hurry a blackjack deal or clear an Exploding Kittens raise. Ordinary keys pass when the page is closed.

`guideFeltCard` in `@neon-cards/ui` builds the kit card for Flip 7 and Exploding Kittens. The aspect constant stays inside that function. Blackjack does not call it. Blackjack's guide uses `BlackjackFaceArt` and `cardFrameVars`. `@neon-cards/game-blackjack` depends on `@neon-cards/ui` so `defineGuide` is the only constructor. The worker still imports `@neon-cards/game-blackjack/rules` only. There is no rule dock on the blackjack table.
## Cloud sessions set themselves up (Platform, 2026-10-15)

A fresh Claude Code cloud session had no `node_modules`, and `pnpm verify` died at `chromium.launch()`: the pinned `@playwright/test` 1.64 wants Chromium build 1248, the container only ships 1194 in `/opt/pw-browsers`, and the Playwright CDN is blocked. `.claude/settings.json` now runs `.claude/hooks/session-start.sh` on SessionStart, only when `CLAUDE_CODE_REMOTE=true`. It runs `pnpm install`, then fills `.playwright-browsers` (gitignored, the same dir CI uses) with the revisions Playwright expects, linked to the newest preinstalled build, and exports `PLAYWRIGHT_BROWSERS_PATH` for the session. When the container already has the right revision it is linked as is. Nothing is downloaded. Local and CI runs are unchanged. Proven in a cloud session: the hook ran twice cleanly, `eslint` and one unit test passed, `pnpm e2e e2e/blackjack.spec.ts` passed 24/24 on phone and desktop, and `pnpm verify` passed on both viewports.

## Felt sentences stay on action cards (Quality, 2026-10-15)

The how-to page teaches every Flip 7 face, so `actionSentence` stays a string for the guide. The felt hint does not. A dealt number or modifier was filling the rule line, and a tap left it up. `feltSentence` is what the table calls: an action card keeps its sentence, and a number or a modifier returns null, which is how the felt behaved before the guide. A tap on a number clears the line. The "only numbers on the table" e2e check no longer skips the rule line.

## Guide quality pass (Quality, 2026-10-15)

Played the how-to page on `f0d64cf`, phone and desktop. The page opens once, the book reopens it, and X, GOT IT, and Escape close it. A tap on a Flip 7 number left its sentence on the felt. [#81](https://github.com/gertzgal/neon-cards/pull/81) (`f8912e2`) keeps that sentence on the guide page. The write-up and shots are in `docs/quality-report.md` and `docs/quality/guide-*`.
## The setup card leaves the top bar alone (Platform, 2026-10-15)

Production on 2026-10-15 painted `.sheet-backdrop` over the whole viewport (`z-index: 100`, `inset: 0`, `rgba(5, 4, 9, 0.6)`). `elementFromPoint` on `nav-back` at `/games/flip7` and `/games/exploding-kittens` hit that backdrop, so the arrow, history, mute, and settings were dim and dead. The card passed no `onClose`, so Escape did nothing. A direct open had no earlier in-app entry, so browser back left the site. A tap on the dim felt already did nothing, and that stays.

The pregame card now covers the felt only (`data-cover="table"`, top 72px, under the 58px phone bar and the 70px desktop bar). Settings stays a full-screen modal and still owns Escape while it is open. The guide still owns Escape while it is open. The card grows a plain Back under Play (`pregame-back`). Back, the arrow, Escape, and browser back (the same history step as the phone gesture) return to the lobby. Opening the card pushes one history marker and drops it when Play starts, so a live table still backs up once to the lobby.

Every game with no stored session shows that card, including Blackjack, which still has no settings. The card there is the description, Play, and Back. A stored session still resumes. New game on a game with no settings still starts the next session on that click, so a forfeited bet is recorded then and not when the player later presses Play. The book sits on this bar too, and it does not auto-open. The first-visit page still opens when the table mounts. `docs/architecture.md` is unchanged.

## Multiplayer architecture spec (2026-10-15)

This pull request proposes a spec. It does not change the architecture contract. `docs/architecture.md` is untouched, and no game, engine, worker, or web behavior changes.

The spec is `docs/multiplayer/spec.md`. Signatures only live in `docs/multiplayer/platform.ts`. Rooms are one SQLite Durable Object each, friends join by link or 4-character code, and the host's explicit leave shuts the room down. A dropped host socket waits 15 seconds before that close, so a refresh is not a leave. That grace is a call this spec makes. Gal's rule still stands. There is no host migration.

The platform builds the seat list. Games stop assuming one human plus N CPUs. `seatsFor` is proposed for deletion in a later pull request, not deleted here. A round starts through `opening()` on `GameDefinition`, so a CPU cascade cannot deal. Flip 7 is the worked example and is not modified here.

Polling and peer-to-peer stay rejected. D1 stays the system of record. The 100,000 row-write illustration stays Gal's planning number. The first real-game pull request is what measures it. Free-plan Durable Object CPU (10 ms versus 30 seconds) and the storage-size sentences on the Cloudflare pages stay open questions in the spec.

## Engine takes a seat list (2026-10-15)

`startMatch` and `replay` now take `{ config, seats, seed }`. `createSession` still builds that list with `seatsFor` and passes it in. Shipped games behave the same. Game tests pass the same list so they compile. That bridge dies when `seatsFor` is deleted.

`GameDefinition.opening` is optional in this slice. A required method would force every game to change before the roster slice. `applyOpening` throws when it is missing or returns null. `ActionRecord.kind` is optional because D1 rows written before this field have no kind. New records set it. Replay uses the recorded kind, and falls back to the seat's kind when the field is absent. `applyOpening`, `autoAct`, `continueMatch`, and `replayTail` return a `Step`, the same shape as `act`, so the caller still gets events. The type sketch's `StoredMatch` stays the room's box. These are calls this slice makes. `docs/architecture.md` is unchanged.

## The unrigged Flip 7 setup check waits out the felt (2026-10-15)

Phone e2e on the engine slice failed two ways on one unrigged 3-CPU deal. A Second Chance leaves its sentence on `card-rule` for about two seconds after playback, so the "only numbers" word scan ran while that line was still up. A seed where the CPUs act before the human can also keep `data-busy` true past 15 seconds, because busy includes playback. The check now waits until `card-rule` is gone, and the settle wait is 45 seconds. The sentence stays on the felt. The test was reading it too early.
## The roster owns the seat list (2026-10-15)

`seatsFor` is deleted. `soloSeats` in `packages/engine/src/roster.ts` is the only solo builder. `createSession` calls it and passes the list to `startMatch`. The previous slice's bridge is gone.

Solo score games keep the ids `you` and `cpu-1` onward. `position: 'last'` still puts the human after the CPUs. Blackjack stays `player` plus the house seat `dealer`. This slice does not rename seats to `s0` and does not rotate by `seed % length`. The room roster will do both, and rematch will rotate. Flip 7 and Exploding Kittens tests, rigs, and e2e assert today's ids, and a seed rotation would change who is dealt first on every existing seed. `rigForSeats` already maps the literal `you` onto the human id, so a later id does not rewrite rig strings. e2e selectors stay `seat-you` and `seat-cpu-N`.

`packages/room` does not exist yet. `soloSeats` lives in the engine until that package is the only builder. The worker does not grow a second list.

Flip 7 is version 2. `toAct` is null on `ready` and `roundOver`. `opening()` is `{ type: 'nextRound' }`. The dealer is the last seat on every seed, so the first card goes to the first seat. `Flip7State.human` is gone. `canOpen` defaults to true on the table, so solo still deals itself. A room can pass false later. When `toAct` is null and the posted action deep-equals `opening()`, solo HTTP calls `applyOpening`. Anything else is 400. Replay applies a logged opening the same way, so a saved game still rebuilds. The CPU loop still does not deal.

Cross-project edits, logged here. Flip 7 gained the opening, the fixed dealer, the rig mapping, and the `canOpen` gate. Exploding Kittens and Blackjack lost `seatsFor` and gained `house`. Blackjack's human id stays `player`. The coin contract fixture and the high-card test game gained `house: []`.

`docs/architecture.md` now describes the roster, `house`, and `opening`, because this slice deleted `seatsFor`.

## Room codes have a table (2026-10-15)

`players` gains `nickname` and `nickname_locked`. A new player has a null nickname and lock 0. The lock is 0 or 1. No route sets the nickname yet. Joins will read the row. They will not trust a name on the command.

`room_directory` stores `code`, `game_id`, `host_player_id`, `created_at`, and `closed_at`. The code is the primary key. A worker test inserts one code. No route reads the table yet. `session_members` waits for the history copy.

## A room is a lobby object (2026-10-15)

`POST /api/rooms` with `gameId: 'flip7'` mints a code, writes `room_directory`, and creates one SQLite Durable Object with `idFromName(code)`. The host is seated at `s0`. The other chairs are open, up to the game's max. Solo seat ids stay `you` and `cpu-N`. Room chairs use `s0` onward. That split is this slice's call. Solo rigs keep their ids. A room has no rigs yet.

A player with no nickname gets one here, and `nickname_locked` becomes 1. Later joins read that row.

Join is the WebSocket upgrade. Sockets use the hibernation API. Presence is a socket count on the lobby. Closing a socket drops the count and leaves the chair. Host `leave` closes the room, sets `closed_at`, deletes the object row, and sends a closed frame. `deal` is rejected. The deal slice is the one that plays. `canOpen` is still true for the host, matching the spec's lobby rule, so the frame is not a second source of truth when that slice lands.

Ten failed joins per player per minute return 429. The counter lives in the isolate. A restart clears it. A shared counter can move into D1 if a scanner shows the isolate map is not enough.

The object writes `closed_at` itself. `record.ts` does not exist yet, so this is the one D1 write from the object. The history slice should take it over.

## A room can deal Flip 7 (2026-10-15)

Host `deal` in the lobby builds seats from the chairs. Open chairs become CPUs at the config difficulty, or medium when it is unset. Ids stay `s0` onward. The first deal does not rotate, so the host is index 0. House seats are appended from the definition. Flip 7 has none. The list does not add `config.opponents` on top of the chairs. The seed is `crypto.randomUUID()`. A client seed is ignored. `config.rig` is removed unless `DEV_RIG` is `1`, then `parseConfig` runs. Solo HTTP still answers 400 for `rig` without that flag, because that route already shipped the rejection.

The lobby deal is `startMatch` plus `applyOpening` in one sqlite write. A later `deal` while `opening()` is set calls `applyOpening` only. `deal` during a hand is rejected. `act` runs only when the sender's chair is the human `toAct` and `seq` matches. A repeated `commandId` returns that player's stored frame. A smaller `seq` returns the stored frame for that seq. A larger `seq` is `{ type: 'rejected', reason: 'seq' }`. The socket is already open, so this is not an HTTP 409. The generation increments in the same write. The handler does not await before that write.

The frame `view` is `definition.view`. A watcher, and a seated player's own frame, never receives the match. The object keeps `rng` and `config` on the stored match so the next action can run. Retry rows store the frame. `canOpen` on a live frame is true only for the host while `opening()` is set. `back`, `rematch`, and turn timers stay rejected until their slices. A live join reattaches a seated player or adds a watcher. It does not put a new human into a hand that has already started. `packages/room` still does not own `soloSeats`. The worker calls `startMatch` for solo sessions, and this slice is the room caller. A lint that forbids a second builder waits until solo moves.

## One alarm runs the turn and the host grace (2026-10-15)

A live human's turn stores a deadline 30 seconds out. The first time it lapses, `autoAct` plays one action at the room's filler difficulty and the chair stays human with misses 1. The second lapse flips that chair to `cpu` with `away` set, then `continueMatch`. `back` from that player flips the chair to human again. The frame shows the covered seat as a CPU with the nickname and no difficulty.

Host grace is 15 seconds from the moment the host's socket count hits 0. An explicit `leave` still closes immediately and does not arm grace. Reconnecting clears the grace. One `setAlarm` points at the earliest of the turn, the quick window, and the grace. Flip 7 has no quick window, so that deadline stays empty. On a wake, a due grace closes the room and does not play the turn. A retry whose stored deadline is already in the future writes nothing. Quick decline for a game that sets `meta.quick` is still the next slice. This one only clears a quick deadline if one is ever due, and Flip 7 does not set one.

## Rematch rotates, and a watcher can take a CPU seat (2026-10-15)

`rematch` is host-only and only when the room phase is `over`. It mints a new `historyId` and a new server seed, then starts a fresh match. It does not call `startMatch` on the old one. Playing chairs rotate left by one and are numbered `s0` onward again, so the previous second seat goes first. House chairs stay at the end. Flip 7 has none. Misses reset. Remembered commands belong to the new match.

`sit` with a `seatId` holds an open CPU chair (`away` null). A covered friend is not an open chair. The player must not already be seated or holding. During a hand the hold waits. At `between` or `over`, including the deal that starts the next round and a rematch, the hold becomes a human chair and that player leaves the eye list. A hold stores the nickname because the spec's hold has no name and the chair caption needs one. The eye count stays `eyes` on the frame. The shell's `spectator-count` is the next slice.

## Rematch waits for Deal (2026-10-15)

The first cut of `rematch` also called `applyOpening`. The spec leaves the new match undealt. `rematch` now stops after `startMatch`. The host uses Deal for the opening, the same command as the lobby.

## The shell plays a room (2026-10-15)

Play with friends posts `flip7` and opens `/r/:code`. The code on the screen is the same 4 characters. Join is that link, or the code typed once on the home screen. The nickname is the one the server locked. The shell does not ask again.

Deal, I'm back, Leave, Rematch, and Take seat are shell controls. `spectator-count` is `eyes`, and it sits outside the table. The table is passed `canOpen` false so a ready Flip 7 does not deal itself. `?rig=` is sent as lobby settings and only sticks when `DEV_RIG` is `1`.

The live frame gains `backSeat`. The spec's display seat already drops `difficulty` for a covered friend, and that is not enough for the covered player to know the chair is theirs. `backSeat` is that seat id, or null.

## Exploding Kittens shares the room (2026-10-15)

Setup accepts one or more humans and starts the first of them. A seat id that is not in the order gets an empty hand, no known cards, and no actions. `GameMeta.quick` for this game is `pass` and `nope`, and the decline is `pass`. The room arms the 5 second deadline instead of the 30 second turn while every legal action is one of those types. The alarm plays that decline. Misses stay put. A game with no `opening()` deals by `startMatch` alone. Flip 7 still opens with `applyOpening`. Blackjack stays off the room route.

## One finished Flip 7 writes nine Durable Object rows (2026-10-15)

The object still stores the room as one snapshot row. It does not insert a step row, and `record.ts` still does not exist, so the object still writes `closed_at` itself. The measurement is that snapshot design, not the step-row design in the spec.

The sample is the `win` rig. One human and three medium CPUs. Deal, hit, stay. The host starts at 190, so the hand ends the match. From the deal through game over the object did 3 snapshot replacements, 2 `setAlarm` calls, and 1 `deleteAlarm`. The only index is the primary key, so those replacements are also 3 index updates. Counting the row, the index, `setAlarm`, and `deleteAlarm` gives 9 Durable Object row writes. The same three commands carried 12 `ActionRecord`s, because the CPU cascade sits inside the stay. The lobby before the deal was 3 more snapshot writes and 1 `deleteAlarm`. No room row was deleted.

Local `performance.now` around the command peaked at 3 ms, and the handler peak was the same 3 ms. The snapshot read was under the timer, so it recorded 0 ms. No alarm ran in this test, so alarm time is 0. These are local wall times. They do not decide the free-plan CPU cap.

At 9 writes for a hand of this length, 100,000 writes a day is about 11,000 such hands. A longer match repeats the per-command cost. One human command is one snapshot, one primary-key index update, and one `setAlarm` while a human still has a turn. That replaces the 330 illustration for this short hand only. The free-plan alarm and WebSocket sample is still open until the preview worker records it.

## The preview worker completed the room command and the alarm (2026-10-15)

The sample is a separate Worker, `neon-cards-multiplayer-preview`, at `https://neon-cards-multiplayer-preview.gal-9700.workers.dev`. It is not the production script `neon-cards`. Its D1 is `neon-cards-multiplayer-preview` (`184cecdd-8ee7-436b-9cad-82f7ad09ea4b`). The Durable Object class `RoomObject` is the SQLite migration `v1`. `DEV_RIG` is unset. Usage model on the script is `standard`. Observability invocation logs are on.

Two browsers played Flip 7 room `Z4Z8` on that URL. The host was Lucky Robin on a 1440x900 window. The guest was Neon Ace on a 390x844 window. The host dealt, hit, and stayed. Both clients showed the same code, their nicknames, `spectator-count` 0, and the Flip 7 table.

Workers observability `cpuTimeMs` for script version `3e77cf3b-0efd-49c6-af03-8e933e6ebe3b` (the app upload, not the probe):

| Request | CPU | Outcome |
| --- | --- | --- |
| RoomObject alarm | 4 ms | ok |
| RoomObject WebSocket message | 1 ms and 6 ms | ok |
| RoomObject WebSocket close | 2 ms and 2 ms | ok |
| POST /api/rooms (Flip 7, HTTP 201) | 15 ms and 17 ms | ok |
| GET /api/wallet (HTTP 200) | 5 ms, 10 ms, and 19 ms | ok |
| GET /api/health (HTTP 200) | 3 ms | ok |
| POST /api/rooms blackjack (HTTP 400) | 10 ms | ok |

No invocation returned `exceededCpu` or error 1102. The room command peaked at 6 ms and the alarm completed at 4 ms. Both are under 10 ms, so this sample does not authorize splitting the CPU cascade. Isolate fetches for wallet and room create went to 19 ms and 17 ms and still finished with outcome ok. Two GETs of `/api/rooms/Z4Z8` were `canceled` at 10 ms and 11 ms because the WebSocket upgrade leaves the worker. That is the handoff, not a CPU cap. Production `neon-cards` was not the upload target. Its binding is still the production D1 and it has no `ROOMS` binding.

## The room bar sits clear of the score (2026-10-15)

Gal's proof shots showed the room chips covering the `0/200` pill, no how-to-play book, and opponent rows with no names. The chips were an absolute bar painted over the table HUD. They now render in that HUD, on a full-width row under the score and the icons. The book is the same guide button solo uses. A room does not pass the solo new-game control, because a room has no solo reset.

Flip 7 and Exploding Kittens had hidden `.nc-seat-name`. Captions are visible on every seat, including the human's own. A human caption is the nickname. A CPU caption is the name `roomSeats` already assigns from the nickname list, plus an 8-bit bot. A covered friend stays a CPU chair and keeps that player's nickname, with the bot, because the chair is being played. The difficulty word stays off the felt. The phone seat puts the caption on its own row so the name is not squeezed into the card column.

The solo bar stays 58px on a phone and 70px on a desktop, which is what the setup sheet clears at 72px. Only a bar that contains the room chips grows onto a second row. The Exploding Kittens caption sits above the hand, in a column, so the name does not push the play reason past the screen edge.

## The room table uses the solo card budget (2026-10-16)

A four-seat phone room was taller than the viewport. The name sat on its own row, the hand kept 40px of lift it never uses, and the middle zone was the only row allowed to shrink. It shrank under the draw pile, so the pile painted over the seat totals. `fitTable` starts from `tableMetrics` and scales the hand and the compact cards until the column fits. A phone name sits beside the cards again. A short phone may also drop the felt from 178px to 132px, which still holds the 54px buttons. `POST /api/rooms` accepts a chair count inside the game's min and max so a 2-player room is not forced to four seats.

## The local Flip 7 hand stays face up (2026-10-16)

The room proof showed card backs in the big hand. That line was busted. `cardsOf` turned every busted line face down as soon as the BUST stamp landed, which is earlier than the round moving on, and it hid the local hand with the opponents. The local numbers stay face up through a bust, including after the stamp, until the next round clears them. An opponent line still turns face down after its stamp.

A phone strip keeps the solo 8px gap and shrinks until the cards sit side by side. Four cards at 390 no longer overlap inside a row that has room for a gap. A short phone keeps the solo pile and seat-card size, and the hand takes the shrink, so the pile count is not sitting on BUST and the turn card is not a sliver. A desktop room hand is 70% of the solo desktop hand, with a 12px gap, and the player spot keeps it centered. Solo Flip 7 is unchanged when it is not a room.

## A busted local hand keeps its ink (2026-10-18)

The shared bust treatment halves a card's brightness. That reads correctly on a face-down opponent line. On the local line it muddies the numerals, so a busted hand can be mistaken for card backs. The local cards drop that dim and keep their ink. The pile's stacked edge is the height of the compact card, and the count sits under it with a gap, clear of the seat's BUST.

## A short desktop room keeps its buttons (2026-10-18)

At 1280x800 the 70% room hand left Hit and Stand past the bottom edge. Only their tops were on screen. 1440x900 still holds the 70% hand. The short desktop drops the hand to half the solo size and tightens the Flip 7 vertical gaps, so both buttons sit fully inside the viewport. The pile and the seat cards stay at the solo compact size.

The played-card line was anchored on the middle of the draw pile. On a phone the fading Second Chance words sat on that card. The line now starts above the pile, and a follow-up frame lifts it again if the intro scale still touches the card.

## Multiplayer tables wait for a picture (2026-10-18)

Gal approves the Exploding Kittens and Blackjack room pictures before either table is built for more than one human. The picture is `docs/multiplayer/ux.md`. This pull request does not deal a room hand and does not change solo play.

Blackjack uses one shared dealer, not a table per seat. The room stays score only. Each hand is 1 point, the host Deal starts it, and there is no chip rack. `seats.max` becomes 5 in the later game pull request so four playing seats and the dealer fit. Solo stays chips, id `player`, and max 2. A split is two hands on one seat. The 30 second deadline refreshes after each action while that human is still to act.

Exploding Kittens keeps the room it already has. Opponent rows show at most four backs and a count badge. Favor between humans is a give on the target's own screen. A pair steal does not show the face to anyone else. Other seats see a dead hand, and they see a defuse with no plant index. Nope is two buttons on the 5 second quick deadline. A chosen card takes an outline instead of a lift.
## A drawn kitten left the Defuse dead (2026-10-15)

Raise-then-Play (`88bcd30`, `b30dc33`) only raises a card on a turn, a Nope, or a gift. A defuse pending is none of those, so a tap on the Defuse did nothing and the rule sentence never appeared. Play, given a raised Defuse, asked `playChoice` as if it were a turn and got "Need a matching pair." The placement control was a 16px tick with no visible label. The guide says to play a Defuse. The table did not. The prompt read as frozen: the kitten was up, the Defuse did not answer, and the slots were a hairline.

The rules are unchanged. A defuse is still `{ type: 'defuse', index }` for every index from 0 through `draw.length`. Play does not pick an index. The Defuse rule sentence stays above the hand for the whole prompt. The Defuse card is `action-card-defuse` and a tap only raises it. `insert-0` reads Top and `insert-<drawCount>` reads Bottom, in one scrolling row tall enough to hit. A rejected playback beat settles onto the server view instead of leaving `data-busy` set and the slots unmounted. `docs/architecture.md` is unchanged.
## Flip 7 hand scales to the screen (Flip 7, 2026-10-15)

On a phone, four or more number cards ran off the right edge and the score badge was cut off. The opening card was also too big. The straight row that overlaps and then scrolls stays Exploding Kittens' hand. Flip 7 replaces that.

The number row is one straight line. It does not wrap, scroll, fan, or rotate. Opening cards draw at 80% of the shared hand size. As cards are added they scale down, with a small gap, so the row and the score badge stay inside the viewport on phone (390×844) and desktop (1440×900). The room is the player row minus its padding, the gap, and the badge's measured width. Modifiers sit in their own straight row above and scale the same way when they would overflow. The largest realistic line is seven number cards plus modifiers. Ranks stay the neon numerals, sized from the card. The bottom-zone sentence in `docs/architecture.md` now says this.

## A phone left the Defuse off the strip (Quality, 2026-10-15)

`afdfcc0` raises the Defuse and keeps its sentence up, and that card is on screen at 1440×900. At 390×844 the hand is still the scrolling strip, scrolled to the first card. The Defuse is last. Its box was x 768–918, so a tap could not land on it. The bury sentence and Top were on the felt. The rules are unchanged. When the prompt is a defuse, the strip scrolls until that card fits, and it does not move a card that is already inside. `docs/architecture.md` is unchanged.
## Setup bar quality pass (Quality, 2026-10-15)

Played `b0c1301` on phone and desktop, before `afdfcc0` and `f481485`. The setup card leaves the top bar clickable. Back, the arrow, Escape, and browser back return to the lobby. Play lands on the table, and the first-visit guide opens over it. A still cursor does not open a rule. A Flip 7 number tap leaves no sentence. The phone line "Need a matching pair." still ends on the felt. No new bug, so this pass is the write-up only. The shots are in `docs/quality-report.md` and `docs/quality/setup-*`. [#84](https://github.com/gertzgal/neon-cards/pull/84) was left alone.

## Defuse and hand quality pass (Quality, 2026-10-15)

Played `afdfcc0` and `f481485` on phone and desktop. The phone Defuse was past the strip. [#89](https://github.com/gertzgal/neon-cards/pull/89) (`3bfe4d3`) scrolls it into view. The Flip 7 badge stays on screen through seven numbers, a number tap leaves no sentence, a held Freeze still shows its sentence, and a bust still ends the round. The setup bar stays clickable and Play lands on the table. The write-up and shots are in `docs/quality-report.md` and `docs/quality/defuse-*` and `docs/quality/hand-*`. [#84](https://github.com/gertzgal/neon-cards/pull/84) and [#88](https://github.com/gertzgal/neon-cards/pull/88) were left alone.
## Hands fit the screen (2026-10-15)

Production defuse placement on a phone (390×844), eight cards in hand and twenty-three slots: the fourth card ran from x=336 to x=486, five of the eight cards passed the right edge, eleven slots sat outside the viewport, and Bottom was at x=638–702. On desktop 1440×900 the old straight row, still 180px wide with a 129.6px step, put three cards of a thirteen-card hand past x=1440 (rights 1479, 1609, and 1738). The bury itself worked. The fail was overflow. The `crowd` rig deals that thirteen-card hand with a kitten on top so the viewport test hits the same bar.

The shared `fit` row is now the hand for Flip 7 and Exploding Kittens. One straight line, no wrap, no fan, no horizontal scroll. Cards scale down, and the gap stays about 12px until tightening it is the only way to stay inside. The empty Play column collapses so a defuse hand can use the width. The slot row flexes inside the control bar, so Top, the ticks, and Bottom all stay on screen. A slot click still buries the kitten.

Flip 7's round score moves off the side of the row. It sits centered above the hand, next to the progress marks, including a one-card hand. The marks shrink only when that is what keeps them on screen. Nothing sits beside the cards, so the row is actually centered. Phone cards stay at 80% of the shared hand. Desktop cards open at 70% of that size (56% of the shared hand). Blackjack keeps its fan. The same viewport check covers it: a hand card, a slot, or a button outside the viewport fails the test on phone and on desktop, including 1920×900. `docs/architecture.md` bottom zone says this.

## Hands-in-view quality pass (Quality, 2026-10-15)

Played `1088a3f` on phone and desktop. One Flip 7 card keeps the score on the card and on the screen. Four or more numbers on a phone, and five on desktop, stay inside and clear of Hit and Stay. A number tap leaves no sentence. A bust still ends the round. A drawn kitten keeps the Defuse, Top, and Bottom on a phone, and burying Top continues the game. A still cursor does not open a rule. "Need a matching pair." still ends on the felt. A four-card blackjack hand stays on screen, the hole stays down, and Hit, Stand, Double, and Split stay reachable. The setup bar stays above the card. No new bug, so this pass is the write-up only. The shots are in `docs/quality-report.md` and `docs/quality/hands-*`. The open multiplayer PRs were left alone.

## Layout check in the verify skill (Platform, 2026-10-18)

`verify-neon-cards` already started the built app and drove it in Chromium at 390×844 and 1440×900. That pass screenshots and checks `data-testid` text. It never measured overlap or clipping, and it never opened 360×640 or 1280×800.

The same skill now has `pnpm verify layout`. It plays three real tables on that stack: an Exploding Kittens defuse (eight cards, twenty-three insert slots), a Flip 7 hand at score 60 (number row, modifier row, seven slot marks, Hit and Stay), and a blackjack hand at 10/20 (player cards, dealer cards, Hit, Stand, Double, Split). Each scene runs at 360×640, 390×844, 1280×800, and 1440×900. A hand card, slot, or action button fails when its box leaves the viewport, a scrolling ancestor clips it, a fit row overlaps its own cards, slot ticks overlap, action buttons overlap, a Flip 7 progress mark overlaps a card or a button, or a click point on an action button or an insert slot hits something else. The progress marks do not take clicks, so a hit test on them lands on the table underneath. A blackjack fan may still overlap itself. The layout browser sets reduced motion so sway does not move boxes during the measure. Evidence is `layout.json` plus one screenshot per viewport and scene.

No second skill. Product layout code stays as it is; the open multiplayer phone-fit PRs own those files. `features/README.md` stays untouched because the rooms PR is editing that index. `features/layout-fit.md` is the map entry, and `SKILL.md` points at it. `docs/architecture.md` is unchanged.

## Shared table fit (Platform, 2026-10-18)

Gal adopted the engine the same day. The paragraph below that describes equal bands, 15×15 slots, and a duplicate-PR or wallet follow-up is the first draft, and it is not the design. The adopted rule and the measurements are in `docs/layout-rearchitecture.md` and in the review entry under this one. `docs/architecture.md` is unchanged. Open PRs #84 and #88–#103 already edit it, and this PR does not replace that contract and does not merge. PR #104 (`4fa0935`) also appends this file, with the `pnpm verify layout` decision. This branch is not rebased onto #104. `docs/decisions.md` is `merge=union`, so the two 2026-10-18 sections can interleave. This entry does not revert theirs.

The layout bug is structural. Eight viewport-exit findings (#40 twice, #61, #73, #77, #86, #89, #95, plus the fail comment on #85) came back after a shared `fit` row existed, because six placers on `main` still pick a card size themselves (`handLayout`, `straightRow`, `fittedRow`, blackjack `layoutHand`, Flip 7's phone and desktop scales, Exploding Kittens' `fittedRow` call and `scrollToCard`). Seven policy PRs wrote those rules (#40, #50, #61, #86, #89, #95, open #103). Five overlap findings (#27, #40, #69, #83, open #102) are a box on screen covering another box. Four "too big for the band" statements overlap classes 1 and 2 and get the same fix. A face-down local hand is one case (open #103), not a second project.

`placeTable` is the only new placer. Viewport and chrome in, frames out. A row is an id, a count, and a role. Scale, gap, minimum card size, fan, and scroll-into-view do not typecheck, which is the #89 failure. Solo and multiplayer call the same function. The prototype fits an 8-card hand and 23 slots, and a 13-card hand and 23 slots, at 360×640, 390×844, 1280×800, and 1440×900. A room-shaped table (three opponent rows, an 8-card local hand, four buttons) fits 360×640 and 390×844, and the local hand is the same box as the solo hand (45×63 at 360, 48×67 at 390). There is no second size constant. Opponent cards come out larger only because those rows have fewer cards. A compact-opponent factor is how #103 started, so this proposal does not add one.

The first prototype killed two ideas, and Gal then killed the replacement. A minimum card width of 28 cannot hold 23 slots in 360px (23×28 = 644), so that draft had no floor and the slots came out 15×15. Chrome taller than the viewport used to drop the hand, and the next draft flattened it to 45×1. Equal bands capped a 720×360 button row at 414×207 and made the score 90px tall on a phone. None of that is the engine now. The adopted rule is in the next entry.

The lint rule flags the six placers on `main` and does not flag the engine. `pnpm lint` applies it to `prototypes/table-fit` only. Widening it onto the games before the placers are deleted fails the build, and this PR does not edit those files. The overlap and clip check is `auditPlacement` in the unit tests. It fails the #85 phone boxes (NOPE right 486, Bottom right 702) and the #95 desktop rights (1479, 1609, 1738), and it fails a HUD chip covering a score when both boxes are inside 390×844. It passes the engine at the four viewports. That is not a second `pnpm verify layout`. #104 already drives the real tables. This gate is the function those tables should call.

Migration waits until the open room PRs merge, and until Gal reviews this build. Do not rewrite those PRs. Then one PR per game deletes that game's placer and calls `placeTable`. #102's chip-on-score is the audit pair. #103's desktop fraction is deleted, not retuned. The fan in Blackjack goes away when that game moves. The duplicate-PR pairs and the wallet copies are not a follow-up from this PR.

## Gal reviewed #105 (Platform, 2026-10-18)

Adopted. Not pending. Not merged.

One `placeTable` places every table, solo and multiplayer, every game. Blackjack's fan becomes a straight row when that game migrates. The screenshots in `docs/layout-rearchitecture.md` are the look. The game still fans. The minimum item size is 32px, one global rule, with no per-game input. A row that cannot fit at that floor wraps onto another line and still does not clip. At 360×640 the 23-slot row is three lines of 45×45, right edge 360. At 390×844 it is two lines of 32×32, right edge 387. At 1280×800 it is one line of 55×55, right edge 1272. At 1440×900 it is one line of 62×62, right edge 1433. A 15×15 slot inside the viewport fails the audit. Buttons and the score take a shorter band than the card rows: at most half the shortest card item, and never under 32px. On the long table that is a 64×32 button and a 128×32 score. The duplicate-PR bot and the wallet refactor are not part of this work. A face-down local hand stays the one-line type note in the spec. The unit input hash includes `prototypes`, so a change to this engine re-runs those tests instead of reusing a pass that never executed them.

## After shots are the real widgets (Platform, 2026-10-19)

The after shots in `docs/layout-rearchitecture.md` are the same scenes as the before shots. The real cards, labels, badges, and buttons sit in the frames `placeTable` returns. The wireframe boxes are gone. The list under Before and after is every change a player would see. The games are still not migrated. Nothing merges.

## 2026-12-11 · Flip 7 upgrade

Reject incompatible saves at resume and offer a fresh game. The v1 opening dealer consumed a different random draw, so replaying the old log as v2 could change the result. Preserve the original record and history.

## 2026-12-11 · Room rollout

Keep intermediate deployments closed to production room traffic. The Worker reports availability to the shell. The local verification stack stays enabled.

## 2026-12-11 · Hide room controls until the Worker allows play

## 2026-12-11 · Apply the same room availability to Kittens setup

### 2026-12-11 · Keep room results through close
Store only a public score or outcome for each participant in D1. Use an idempotent delivery queue in the room so a failed D1 write cannot erase a round or strand an open directory entry. Keep history separate from solo action replay and chip accounting.

### 2026-12-11 · Keep room commands and deadlines tied to their match
A new match rotates chairs before a separate Deal. A covered chair returns to its owner for the rematch. Commands acknowledge the current private view so retries cannot rewind the UI. Keep only compact, per-match receipts in SQLite. Spectators count once, and guest Leave releases both a chair and any hold. Expose the actual actor and due time, keep the guide manual in rooms, and show immediate snapshots for timed actions. Use migration 0005 for the rolling join limit and return explicit browser handshake errors.
### 2026-12-11 · Let Flip 7 shrink after rotation
Use a zero grid minimum and cap the measured hand by the current viewport. The previous width can otherwise hold the grid open after a phone narrows. Keep a positive minimum size when watcher rows consume the available height.

### 2026-12-11 · Reserve room space for Kittens decisions
Allocate the felt by the actual number of insertion positions and a 32px minimum target. Show up to three backs with an exact count, OUT for eliminated seats, and the decision holder separately from owed turns. Offer direct Nope and Pass controls. Keep solo card selection and layout intact.

### 2026-12-11 · Make pregame choices visible in the lobby
The Kittens opponent count sets room capacity including the host. Matching humans displace fillers. Expose seat count, difficulty and clock choices before Deal. A generated name persists until its owner makes one explicit choice, stored atomically. Room labels disambiguate duplicate names. The Home shortcut identifies Flip 7.

Rechecking the final room bar on a short phone showed that Flip 7 still reserved a row for zero extra cards. Collapse the empty row, observe wrapped HUD height and check both opening actions before scrolling.

A connected browser already has its player cookie. Reuse it for replacement sockets to avoid spending the host grace period on repeated wallet requests.

### 2026-12-12 · Give the host time to share an invite

Wait two minutes before the first deal so the host can switch apps to share a link. From the deal onward, including rematch setup, wait one minute. Keep the existing turn clocks and guest controls running. Keep the current guest cues since no guest action changes when the host loses signal. Explicitly ending the room still closes it immediately.

Reconnect with the same cookie and a fresh snapshot. Retry an established room past the first five failures, wake on network return and replace potentially stale connections after tab suspension. Keep the table on screen during that socket refresh. Hold input until the new snapshot confirms the turn and preserve a picked card if the match, seat and move are unchanged. Show the reconnect screen on failure or the existing 2.5 second handshake timeout. Stop on a definitive refusal so a closed room stays closed.

### 2026-12-12 · Restore the host's Next Round action
Between Flip 7 rounds the table's primary action sends Deal for the host. Keep the initial and rematch Deal controls in the lobby. A legacy solo save explicitly offers New game and explains that History remains available.

### 2026-12-12 · Keep the fixed Blackjack table stationary
The full release layout check twice caught a clipped card after dismissing the first-run guide and hitting to six cards at 390×844. The Blackjack root scrolled sideways by 12px even with hidden overflow. Use clip on that fixed root to prevent programmatic scrolling. This one-line Blackjack change unblocks the platform layout gate without changing hand sizing or the verifier.

### 2026-12-12 · Count missed turns in a row, not per match
A second independent review found that a missed turn was never cleared. A player who timed out once lost the chair to a CPU on the next timeout, even 20 turns later. An action the player sends now returns misses to 0, so only two misses in a row hand over the chair. A quick-window timeout still neither adds nor clears a miss.

### 2026-12-12 · Keep face-down card ids private in room frames
Kittens `Drew` events carried the real card id to every socket. Ids survive a shuffle, so a player who had seen a face (See the Future, a card they gave away) could read who drew that card later. The room now swaps the id for a placeholder in frames for every seat but the one that received the card. The rule is on the engine's face-down card shape, not on Kittens event names, so a later room game gets it without a hook. The rules, the solo game and replay are unchanged.

### 2026-12-12 · Ask the host before Leave ends the room
Leave sat beside Deal and Rematch in the room bar, and one tap by the host closed a live match for everyone. The host now gets a sheet with End room and Keep playing. A guest still leaves with one tap.

### 2026-12-12 · Tell guests who acts between rounds
Between rounds and after a match only the host has a button. Everyone else now sees a Waiting for host chip in the slot the turn clock uses, so it adds no new row to the bar.

### 2026-12-12 · Choose a friends game on Home

One Play with friends button opens a choice of Flip 7 or Exploding Kittens. Only choosing a game creates a room. Keep Join by code direct. Keep the shortcut on Kittens setup so someone who already picked the game keeps their seats and bot level. Use the same accessible sheet as End room and ignore late responses after dismissal.

### 2026-12-12 · Fit the Home friends controls on a phone
The friends grid sized its column to the one-line button label, 418px wide, so Join sat mostly off a 360px or 390px screen with no scroll. The column now has a zero minimum and the label scales with the viewport. The code box gets a placeholder and the app font.

### 2026-12-12 · Keep game shortcuts out of the End room sheet
The other reviewer checked #113 and found that the table still read keys under the host's sheet. Enter on Keep playing dealt the next round and H drew a card. The room marks the table busy while the sheet is open, which turns every table shortcut off and leaves the sheet's own buttons working.

### 2026-12-12 · Shift a peeked top on any draw
The same check found that a See the Future preview kept a card another seat had already drawn until the animation settled, because the display matched the draw by card id and the room now hides that id. A draw always takes the top card, so the preview moves up by one on every draw.

### 2026-12-12 · Keep the keyboard inside the End room sheet
A third check found that Tab left the sheet for the guide button behind it, and Enter then opened the guide on top of the question while the turn clock ran. The shared Sheet gains an opt-in `contain`: focus starts on Keep playing, Tab stays in the sheet, the app behind is inert, and focus returns to Leave on close. Only this sheet opts in. The settings and guide sheets keep their current behaviour and could opt in later.

### 2026-12-12 · Play cards and accept room decisions together
Keep one table per match and seat. Render legal choices from the newest private view while the solo effects queue plays each batch in order. A tap on a room button sends the choice without skipping the card flight. Keep tap-to-skip on the felt. Clear Kittens picks at the next game update so a watcher or a finishing effect cannot erase a new choice. Keep solo timing unchanged.

### Effect migration direction

2026-12-12 · Gal chose Design B as the architectural preference for every flow. Public domain operations, including rules, selectors, CPU policies and replay, return Effects with explicit dependencies and expected failures. Internal calculations stay synchronous. The scope includes every game, solo play, rooms, storage, browser interactions, testing and developer tooling. Preserve deterministic replay and versioned data across the change.

Gal prioritized consistent contracts for agents over the small measured overhead in the [initial workloads](effect/1a-regression.md#performance). Establish repeatable per-game measurements before setting regression limits. Start with [1A, a baseline against the working app](effect/1a-regression.md), so a rewrite cannot silently redefine the expected behavior.

Gal deferred Alchemy to a separate infrastructure project. HTTP, D1 and room adapter choices remain open in the [research plan](effect/README.md). This entry records direction. The current architecture contract still applies.

### Effect planning and GitHub Issues

2026-12-12 · Gal chose [GitHub Issues](agents/issue-tracker.md) for execution and the [default triage labels](agents/triage-labels.md). Keep the evolving specs and decision history in the repo so future sessions can find the reasoning alongside the code. Review a phase and its proposed breakdown with Gal before creating issues. Group the agreed work under a phase parent and use native blockers to show which slices can start.

### Blackjack resume and Effect regression gates

2026-12-12 · Gal approved [one automatic retry](effect/1a-regression.md#when-resume-fails) on a transient Blackjack resume failure, then manual Retry or explicit New game. A network failure alone must never cost a player their stake. The fix is separate from the baseline work.

Gal approved [starting isolated HTTP and D1 comparisons](effect/1a-regression.md#completion-and-handoff) after [all three Double checks](effect/1a-regression.md#required-proof) pass. The client must recover a lost reply, both browser targets must show the correct balance and History, and the ledger must prove a single settlement. Require coverage for each affected flow before production migration and the full matrix before closing 1A. This lets research proceed while other checks are being built.

[Behavior and layout failures](effect/1a-regression.md#browser-review) block migration. Review differences at selected settled states before accepting new baselines because a screenshot taken during playback can vary with timing.

### Preserve existing test flows

2026-12-12 · Gal simplified [1A](effect/1a-regression.md) to keep CI fast and avoid duplicating the existing suite. Agents can rewrite or consolidate tests and remove redundant infrastructure while preserving the flows and outcomes already covered. Apply this during each migration PR.

This supersedes the baseline project in [Effect migration direction](#effect-migration-direction) and the three Double checks and full matrix in [Blackjack resume and Effect regression gates](#blackjack-resume-and-effect-regression-gates). HTTP and D1 research can proceed without new tests. Existing verification and visual review still apply. The approved Blackjack recovery change and future performance measurements remain separate work.
