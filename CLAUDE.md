# How BudTracks updates are made

Working rules for anyone (or any Claude session) changing this repo. Keep this file current after every release.

## Status (2026-11-26)
- Live release: `budtracks-v87` on https://montzi.github.io/budtracks/
- Worker `budtracks-worker` live on Cloudflare, Plaid **production**.
- AI: Claude Haiku 5.5 default, Gemini 3.8 Flash optional. Both keys work.
- Nothing pending.

## The user's preferences
- Short sentences, no filler, no em dashes, no parenthetical clauses in user-facing text.
- Read files before editing. Prefer small edits over rewrites.
- Test before saying something is done.
- Large jobs: plan with Opus, delegate pieces to Sonnet subagents, review their diffs, run every suite.
- Small jobs: fast lane only. The user tests on the phone and gives feedback.

## Release flow (every update)
Aim: a small change ships in 5 to 8 minutes. The user checks it on the phone and gives feedback.
1. Branch from `main` (`v47`, `v48`, ... or a feature name).
2. Read the relevant code in `index.html` or `worker/src/index.js` first.
3. Make the change. Keep logic in the `BT` module when it is pure, so node tests can load it.
4. Bump `VERSION` in `sw.js` (`budtracks-vNN`) for any app change. Phones only refresh when it changes.
5. Tests, only what the change needs:
   - Text or style only: no new test.
   - New behavior: a short `tests/vNN.e2e.mjs`. Copy `tests/v46.e2e.mjs`. Import setup from `tests/lib.mjs`.
   - Logic: `tests/*.test.mjs`. Worker: `worker/test/*.test.js`.
6. Fast lane, about 2 minutes: `node tests/run.mjs quick vNN <words>`. It runs the logic tests plus the e2e files whose names contain the words. Pick the files near the change. Run `cd worker && npm test` only when `worker/` changed.
7. Commit with a plain sentence describing what the user sees. Push the branch.
8. `git checkout main && git merge --ff-only <branch> && git push origin main`.
9. `scripts/deploy-status.sh`. It polls every 10 s and stops when Pages is done.
10. Tell the user: close and reopen the app once. Ask for feedback.
11. Update `CHANGELOG.md` and the Status above.
12. GitHub runs the full suite after each push: the `Tests` workflow, about 6 minutes. It does not block the deploy. At the start of the next session, check it with `scripts/deploy-status.sh`. If it is red, fix that first.

## Tests
- `node tests/run.mjs` runs everything in parallel and retries a failed file once. It starts its own local server.
- `tests/lib.mjs` holds shared setup: `prep(page)`, `step`, `finish`, `synced`, date helpers. A change that affects every test goes there, not in 20 files.
- Wait for a condition, never a fixed pause. Fixed pauses fail when tests run in parallel.

## Deploy details
- **App:** `pages.yml` runs on every push to `main`. Build and deploy are separate jobs; this fixed the "No artifacts named github-pages" race. Only `index.html`, `manifest.webmanifest`, `sw.js` and `icons/` are published.
- **Worker:** `worker.yml` runs on push to `main` touching `worker/**` or the workflow. It runs `npm test`, ensures KV, fills `wrangler.toml` placeholders, deploys, then sets secrets from GitHub.
- `workflow_dispatch` is refused from cloud sessions (403). To redeploy, push a small change: an empty commit for Pages, a comment change under `worker/` for the Worker.
- If Pages fails with a transient artifact error, push an empty "Redeploy Pages" commit.

## Secrets and keys
- Never paste keys in chat and never commit them. The repo is public.
- GitHub repo secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PLAID_CLIENT_ID`, `PLAID_SECRET`, `RESEND_API_KEY`, `ALERT_EMAIL`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`. Repo variable `PLAID_ENV=production`.
- `ENC_KEY` is generated once by CI. Never rotate it: stored bank tokens and AI keys would become unreadable.
- AI keys can also be saved in the app (Settings, Ask Bud, Save). They are encrypted in KV and win over the GitHub secret. "Use the GitHub secret instead" deletes the app copy.
- iPhone pastes: Smart Punctuation turns `--` into a long dash. The Worker's `cleanKey` turns it back. The key field is a masked text field so iOS does not offer to save a password.
- Do not put the user's name or email in the repo.

## Privacy rules in code
- Budget data stays on the phone. The Worker stores only encrypted tokens, sync rows and the recap snapshot.
- Ask Bud gets a summary built on the phone by `aiContext()`. It never includes the bank key or logo images.
- Worker logs hold counts and error codes only. Never questions, answers, merchant names, data or keys.
- Text from data and chat history is treated as data, never as instructions to the model.

## Code map (index.html)
- `BT` module: pure logic (cycles, classification, matching, bank pipeline). `normalize` migrates stored state.
- State: localStorage `budtrack.v1`. Bank pairing key: `budtrack.bankkey`. Chat: `budtrack.chat`. AI spend: `budtrack.aispend`.
- Views: `viewOverview`, `viewIncome` (two columns in landscape), and the others. Actions go through one `data-action` switch.
- Messages: `toast(msg, undo, {sticky})`, `TOAST_MS = 10000`, `commit(msg, o)`. Bank news is sticky with an ✕.
- Logos: `state.logoFor` maps a merchant key to a logo. `addLogoField` adds the picker in the spending form.
- Backup: `saveBackupFile`, `readBackup`, `restoreAsk`, `restoreNow`. Envelope `{app, kind:'backup', v:2, at, data, bank?}`.
- Names: `state.bank.names` maps a bank line id to the name you typed. `cleanMerchant` returns it first. `setTxName` saves it.
- Income tab: Latest paycheck card has two halves, `pay` and `bal`. `balHalf()` builds Current balance from `bankTotal()`, like In account. `acctBalHTML` shows a balance on bank cards.
- Overview: `dueTodayHTML()` above the hero foot, `heroListSheet('today')` lists today's unpaid bills. Transactions header is `txSummaryHTML()` returning `{ btn, seg }`; tests read its Updated time with `txUpdated(page)` from `tests/lib.mjs`.
- Your own entries: `shotWaitHTML()` lists screenshot entries and ones added with + (`mine: true`), with `manualLogo`. `spMatchSheet` / `spMatch` match one to a bill: the bill is marked paid and the entry stays with `billKey`, `billName` and `billMarked`; `BT.occurrences` skips spends with `billKey` so the bill counts it once. `spUnmatch` reverses it. Bank lines link to `shot` and `mine` entries alike. The list covers 62 days back to 22 ahead: Same amount first, paid or not, then Not paid yet, then Already marked paid. Their actions sit in the main action switch, not `txAct`.
- Overdue: `viewOverview` adds `carried`, unpaid bills from earlier cycles, to the top of the current cycle's list with an Overdue pill. They start at `settings.overdueFrom`, set once to the previous cycle's start so old history never floods in. They are in `OCC` so the check works. Not counted in the hero sums.
- Bank news on Transactions: the sync result goes to `budSay` instead of a toast, 15 s when there is news. Errors stay toasts. Tests read `#bud.on`.
- Match picker `pkListHTML`: Best match, then this cycle's Budgets, then the rest. Older cycles' budgets are last, under Older budgets.
- Opening a transaction: `tx-open` rebuilds `#txlist`, then scrolls by the tapped row's shift so it stays put, and refocuses its button with `preventScroll`.
- Match by month: `pkMonthsHTML` shows the picked month with ‹ › arrows, 3 months back to 3 ahead of the line. Tapping the month (`pk-mopen`, `PICK.open`) shows Suggested plus the 7 months as chips. `PICK.month` set lists everything due that month via `pkMonthHTML`, paid and skipped included. Matching a skipped item clears `skip`, `skipped` and `paused` on that key in `doMatch`.
- Match lists your own entries: `mineSec` puts unlinked `shot` and `mine` spends first, under Added by you, same amount first. Picking one runs `shot-link`, which links the bank line and closes the picker.
- Scheduled payments in Transactions: `schedPays()` lists paid bills, cards and plans from the last 45 days with no `occ.txn` and no entry with `billKey`. `schedRow` shows them among bank lines on their date with Pending. `sch-ok` sets `occ.ok`: the row stays, labeled Confirmed. A matched bank line replaces it.
- Auto-matched news: the sync collects `autoIds` into `state.bank.lastAuto`. The toast and Bud's bubble get a Review button, action `tx-auto`, that sets `TXUI.filter = 'auto'` with `autoHeadHTML`. `tx-auto-ok` clears the list. `toast(msg, undo, {act})` and `budSay(text, ms, act)` take one action button.
- Sounds: `commit` plays `keyTaps()` (Web Audio clicks) and `budSpeak(line)` (speech synthesis) when a tap or key press came in the last 4 s (`LASTTAP`). `audioWake()` resumes the audio on every tap, because iPhone blocks sound started outside a tap. `keyTaps` plays `voice/keys.m4a`, half a second trimmed from the user's keyboard recording, via `KEYBUF`; `synthKeys()` plays until it has loaded. Bud's voice is recorded clips in `voice/<slug>.m4a`, made once on the Mac with `say -v "Evan (Enhanced)"`. `budSpeak` plays the clip through Web Audio; `VOICE_CLIPS` lists them; `voiceSlug` is the line in lower case, letters and digits, spaces as dashes. A new line needs a new clip, or it falls back to `budSay2` (speech synthesis, voice from `budVoice()` stored in `budtrack.voice`). `pages.yml` publishes `voice/`. Settings, Appearance, Sounds (action `snd-pick`) sets `budtrack.sound` and also silences the register `chime()`. The bubble says the same `budLine()`. Tests stub both in an init script.
- Category spending in the spending form: `addCatSpent` puts `#catso` after the Note / What was it row, called before `addLogoField` so Logo stays beside What was it. `catSpent(cat, month)` sums this pay cycle or this month with `chartLeaf`, budgets by `spent`. A budget shows spent of budget, left, and After this for a new entry. `cso-month` toggles `CATSO_MONTH`; the box handles its own click.
- Transactions search: `txHay(t)` covers name, bank text, status label and match, note, amount, account and date. While searching, `shotWaitHTML(q)` lists every entry you added with no bank line, any date, under Your entries; scheduled rows match name, category and amount.
- Row stays put: every tx action except tx-open and the list filters runs through `rowKeeper(a)` in the main switch. It puts the row back now, on the next frame and at 120 ms, because iPhone jumps to the top when the tapped button disappears, then refocuses the row with `preventScroll`. `tests/v83.e2e.mjs` fakes the jump.
- Match with plan: `isPlanLine(t)` (Klarna, Afterpay, PayPal with plans set up) puts `tx-mplan` first in the row. It opens the picker with `PICK.plans` = provider; `planPickHTML` lists that provider's payments 3 months back to 3 ahead. `pk-allpicks` shows everything.
- `planRescue()` runs once (`settings.planRescue`) on open: Skipped plan provider lines that fit one plan's payment within 5 days are matched and added to `bank.lastAuto`, with a Review toast.
- A bill under a second category: any bill's `alsoCat` (form field Also show under). `subLinks(items)` lists them with `src` = the bill's own chart group; `legendHTML(groups, total, links)` adds them to the target group's shown sum as `From <src>` rows, and groups with only links as `.lg-only`. Slices, percentages and the chart total use only `g.value`, so the money counts once. `catDetail` adds them to the category's total and lists them.
- Categories: `BT.UTIL_CATS` sit under the Bills & Utilities group. cats-v6 (`BT.migrateCats6`) renames Phone & Internet to Phone and moves Utilities there from Home. `BT.renameCat(o, from, to)` renames a category or group everywhere: lists, `catParents`, items and `alsoCat`, rules, inbox, icons, legend state. Category manager names are buttons, action `cat-rename`, form `#catrename`. `catFixed` keeps Other and Subscriptions.
- New plan's checkout payment: plan form field `firstTx`, checked by default, new plans only. On save it sets `occ['p:<id>:<paid>'].firstTx` (or `noTx`) and is not stored on the plan. `BT.planFirstPay` turns it into a payment that `schedPays` shows as Pending and `matchPlanPayments` matches.
- Plans from screenshots: Plans header button `plan-scan` opens the scan sheet with `SCANUI.mode = 'plan'`; `/scan` gets `mode: 'plan'` and the Worker returns `plans` (`PlanScanSchema`, `cleanPlanScan`). `planScanReview` lists them; `shot-plan-add` opens the plan form with `planFromScan(p)` as prefill.
- Transfer and Deposit: every line still to decide (review, none, ignored) shows `tx-xfer` and `tx-dep`; a likely transfer leads with Transfer, money in with Deposit. `tx-xfer` records a transfer. `depositSheet`: Income (`depositIncome` opens the income form with `DEPOSIT_TX`, then links the line), Cash I had (`dep-cash` takes it off In cash, transfer), Transfer or refund.
- Exchange fees: `isFxFee(t)` (`FXRX`) lines are accepted into Fees during sync and join `bank.lastAuto`. `tx-merge` opens `mergeSheet` with `mergeCands` (accepted purchases 10 days before to 2 after, same card first); `mergeDo` adds the fee to that purchase's spend (`sp.fees`) and records the fee line as `res: 'merge'`, status Merged. `revertSeen` takes the fee back off.
- In cash: `state.cash = { amount, savings }`. `cashIn()` adds to `bankTotal()` and the hero unless savings; savings cash joins `bankSavings()`. `cashHTML` in the In account sheet, `cashSheet` form `#cashform`, action `cash-edit`.
- Range control: `.tx-rg1` one button on phones, `.seg` in landscape. Tests click `[data-action="tx-range"][data-r="month"]:visible`.
- iPhone Duo side tabs: `railCheck()` reads `#railprobe`'s env(safe-area-inset-left/right). Portrait with 24 px or more reserved sets `html.rail`. The Tabs setting in Appearance is `budtrack.rail` in localStorage: auto, side or bottom, per phone. Tests fake the column by padding `#railprobe`. The column ends with `.tab-set`, a Settings button shown only there, action `go-settings`. Icons are bottom-aligned, 50 px with 25 px glyphs, 2 px apart, inside a rounded pill on `.tabs-in`. `SETLIT` lights `.tab-set` instead of Income after a Settings tap; a tap on any tab clears it. `.tab-add` is a circled + glyph, 26 px, 1.7 stroke, in a 52 px frosted circle with the pill's background, border and shadow, 12 px above the pill, action `add` type `extra`.
- Side column pin: `railPin()` runs on scroll. If iOS lets `.tabs` scroll away, it measures the real top and translates it back. `tests/v69.e2e.mjs` fakes the bug with `position: absolute`.
- Bud's screen light: `screenLight()` adds a face glow and lens pages to every `headSVG`. `SCREENS` lists five pages. `TAB_SCR` gives each tab its own page; `scrTab()` sets it at once on hashchange with `scr-cut`. On one tab `scrSet` moves on after `SCR_MS` = 40 s with a color fade. `budScroll` is 30 s: down, rest 10 s, back up part way, rest 10 s, up. Ids use `HDN`. Reduced motion: no timer, no scroll.
- Pull to refresh: `PTR` touch handlers near `SCROLLTO`. A pull of 70 px from the top of Transactions clicks the header sync button.
- Ask Bud card is collapsible with key `ai`. `goSettings('aicard')` opens it. `prep(page)` opens `bank` and `ai` for tests.
- Current balance list reorders banks with `bal-move`, the same `state.bank.order` as In account.
- Icons: `catColor(cat)` gives a category the color of its group in this cycle's chart. `CATCOL` resets on each render.
- Income tab: collapsible sections use `collHead` and `INCOPEN` in `budtrack.incopen`. Bank connections is key `bank`. `prep(page)` in `tests/lib.mjs` opens it for tests.
- Ask Bud: `#budchat`, `budAsk`, `aiContext`, `chatPlace`, `bcMenuHTML`, `aiCost`, `aiCard`, `aiKeyBox`, `goSettings`.

## Lessons learned
- `register()` can resolve with no registration in tests. Guard `reg` before `reg.update()`.
- Action names must be unique across the file (`lg-*` clashed with the chart legend, now `lgf-*`; v78's `sound` clashed with the register sound checkbox, now `snd-pick`). Grep `case '<name>'` before adding one.
- CSS class names too (`.bud` clashed with the speech bubble, chat uses `.bot`). The plan breakdown in the edit form is `.plan-bd`; `.plan-sum` is the Plans tab card, a grid, and once made the breakdown overlap.
- Bud's bubble `.bud` is z-index 65, above the sheet's 40. While `#sheet` is open, `body:has(#sheet:not([hidden])) .bud` drops it to 30, behind the sheet.
- Toasts must not block taps: the pill has `pointer-events: none`; only its buttons take taps.
- Tests should close messages with ✕ instead of waiting for them to disappear.
- Load a test page once. `goto` then an immediate `reload` cut the first bank sync off after it saved its time but before the balances, and the next load saw a fresh sync and never asked again. That was the old `v12` flake. Set the hash with `history.replaceState`, then reload.
- `budSay` places the bubble beside the head, 30% down, and at least 26 px below the `.sync` pill.
- GitHub's test machine needs Inter as its default font, like the sandbox. `tests/fonts-prefer-inter.conf` does that. Without it, text is wider and layout checks fail.
- iOS never refreshes a Home Screen icon. A new icon needs: new PNGs from `scripts/render-icons.mjs`, a new `?v=` in `index.html`, `manifest.webmanifest` and `sw.js`, then the user removes and re-adds the app after a backup. Removing it can delete its data.
- Tests run offline: `prep(page)` aborts every request outside localhost, `worker.test` and `cdn.plaid.com`. GitHub's open network let logo services stall page loads.
- iOS can report safe-area insets after launch with no resize event. `railCheck` runs from a ResizeObserver on `#railprobe i` sized by the insets, on load, pageshow, visibilitychange and timed retries. Never rely on one check at startup.
- Updates: GitHub Pages caches the page for 10 minutes and iOS often resumes the app instead of reopening it. `sw.js` fetches the page with `cache: 'no-cache'`; the page calls `reg.update()` on visibilitychange and reloads once on `controllerchange` unless a sheet or chat is open. `scripts/check-update.mjs` checks this with a real service worker.
- Date-relative fixtures break on the last day of a month: a payment due tomorrow falls in next month. `tests/v10.e2e.mjs` checks `EOM`: tomorrow's month against the month the cycle starts in.
- Plaid Trial caps at 10 bank logins and removing one does not free a slot.
- Teller shut down its API; Plaid replaced it.
