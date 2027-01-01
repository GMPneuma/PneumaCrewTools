# PneumaCrewTools

Crew management tools for Foundry VTT v13 and the Cyberpunk RED Core system.

The **User Settings** gear lists **Learn Combat** first for players who have yet to finish the Combat Tools tutorial. Click **Done** on the final step to dismiss the shortcut. The walkthrough remains available in Combat Tools settings.

On character sheets, **Skills (86)** shows total skill points, counting difficult skills twice. **Role (Stats 62)** shows the sum of the ten base STATs using maximum LUCK and EMP. These example totals exclude temporary bonuses.

The Improvement Points ledger shows **Total IP awarded** below the current balance. It sums recorded increases, including Crew Tools payouts. Spending and manual balance resets do not affect it. Deleting an award or clearing the ledger removes that history from the total.

Local performance updates: HUD exclusion data is computed once per refresh. HQ server-room synchronization batches queued changes, ignores unrelated Actor updates before Journal lookup, and skips unchanged ownership writes. Map/HUD resize notifications coalesce per animation frame, and unchanged map-position CSS properties are not rewritten. Live Foundry verification pending.

Version 1.0.10 includes payouts, downtime projects, shared headquarters, IP spending
and treatment rolls, with character records stored in native Foundry Journals.

## Install and update

Choose the manifest that matches your Foundry version.

| Foundry version | Crew Tools version | Install and update manifest                                                                                             |
| --------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| v12             | 1.x                | [Crew Tools 1.0.22 for Foundry v12](https://github.com/GMPneuma/PneumaCrewTools/releases/download/v1.0.22/module.json)  |
| v13             | 2.x                | [Crew Tools for Foundry v13](https://raw.githubusercontent.com/GMPneuma/PneumaCrewTools/foundry-v13/static/module.json) |

Paste the matching link into Foundry's Install Module manifest field.

GitHub Latest serves the current v13 build. Existing 1.x installations on Foundry v13 can use Check for Updates to upgrade. Foundry v12 users can install 1.0.22 from the link above.

The [v2.0.0 release manifest](https://github.com/GMPneuma/PneumaCrewTools/releases/download/v2.0.0/module.json) remains available for installing that specific version.

## GM Campaign Dashboard

Open the GM Dashboard from Crew Tools. Select a column heading to sort, or use **Columns** to show extra stats, equipment, injuries, roles and last attendance. Column choices last while the window stays open. Online means an active player owns the character. Click a name for that character’s Player Hub, a portrait or stat for the character sheet, a balance for the native ledger, or a pending count to see that character’s notices.

- **Pending** lists GM reviews, player actions and crew bills. Low HP and Humanity remain highlighted in Overview and do not count toward Pending. The existing confirmation controls for acknowledgements and Humanity rolls remain below the dashboard.
- **Projects** shows active projects and vehicle respec progress. Click progress to open downtime.
- **Faction REP** compares each character’s reputation across factions. Click a score for recorded changes or open the payout form to adjust it.
- **HQ** lists improvements and shared rent. Select a name to open its existing Headquarters screen.

Use the GM actions on the left for payouts, calendar, rent, downtime and HQ administration. **DT Days** shows available downtime after reserved medical workdays. Viewing the dashboard does not spend resources or advance time.

## Campaign calendar

A small shared date display provides GM controls to set the campaign date and
advance days. Crew Tools reads Foundry world time as seconds since January 1,
1970 UTC. If an older world's date looks wrong, use **Edit Date** to set it
once. Check active timers before making a large change. With Simple Calendar
Reborn, use its Gregorian preset and **Third Party Module** mode.
See [calendar usage, compatibility, and validation](docs/calendar.md).

## Development

Requirements: Node.js 20.19+ (or 22.12+) and pnpm.

```sh
pnpm install
pnpm check
pnpm test
pnpm dev
```

- `pnpm build` creates the installable module in `dist`.
- `pnpm typecheck` checks TypeScript.
- `pnpm check` checks TypeScript and creates a production build.
- `pnpm test` runs the payout execution and rollback tests.
- `pnpm dev` rebuilds when source files change.

## Module identity and data

PneumaCrewTools uses the `pneuma-crewtools` module ID, settings, and flags.
Existing Pneuma's Payouts world data is not migrated or adopted automatically.
The module API is available at `game.modules.get("pneuma-crewtools").api`.

See [the Journal guide and specifications](docs/journals.md),
[the data model](docs/data-model.md),
[player discovery](docs/player-discovery.md), and [the roadmap](ROADMAP.md).
The inherited project history is preserved under [docs/legacy](docs/legacy).

## Transaction recovery

HQ purchases, personal IP purchases, and payouts coordinate across connected
clients. Player purchases retain their existing document permissions and do not
require an online GM. An unresponsive client blocks a purchase rather than
allowing overlapping writes.

Payout attempts are saved before rewards change in **CrewTools-GM → Payout
Recovery**. Interrupted attempts block further payouts. The GM Dashboard's
**Review Interrupted Payouts** button opens the saved progress for inspection.
Reconcile partial rewards and records, then record reconciliation notes to
unblock payouts. Marking an attempt reconciled never reapplies rewards.

## Spend IP

Player Hub → Spend IP opens a skill and role improvement planner. Filter skills by current rank or name, add or remove planned ranks, and review the receipt before clicking Improve. Costs include every intermediate rank: regular skills cost 20 × the new rank, difficult skills 40 × the new rank, and roles 60 × the new rank.

Each improved skill or role gets one native IP ledger entry, such as `Accounting 0 -> 3`, with the combined cost. Add Another Role loads the system role compendium and purchases rank 1 for 60 IP; current roles must reach rank 4 first. Allocate Tech and Medtech specialties using the native role sheet after purchasing the main rank.

## Downtime

Payouts now award player downtime balances. Players can spend or allocate whole days through Crew Tools Player Hub → Spend Downtime. See [Downtime implementation notes](docs/downtime.md) for the workflow, Journal format, and current limitations.

**Treatment**, directly below Spend Downtime, provides the Combat Tools Treatment Roll layout for the Hub's selected healer: patient selection, stabilization and Body/Head QuickFix or Treatment rolls. It works independently of Combat Tools and supports named patients without Actor access. See [Treatment rolls](docs/treatment-rolls.md).

The inbox-shaped token control opens the Crew Tools Player Hub: payout acknowledgements, current resources, downtime spending, and the multi-HQ viewer. Rent & Lifestyle now supports GM-issued monthly bills, percentage modifiers, personal payments and pending HQ contributions. Campaign price charts are awaiting the supplied tables; see [Rent & Lifestyle](docs/rent.md).

## Headquarters

Manage multiple HQs with images, container Actors and improvements through the Player Hub. Shared HQ IP comes from payouts. See [Headquarters notes](docs/headquarters.md) for folders, permissions and Journal formats.

See [Actor identity and exclusions](docs/actor-tracking.md) for the module-wide Actor tracking audit and the Never list these Actors setting.

## Hustle tables

Crew Tools creates and maintains its own Hustle RollTables. GM-created custom RollTables are read without modification. See [Hustle table format and planned integration](docs/hustle-tables.md).

Netrunners see their inventory cyberdecks in the Player Hub, with native Owned/Carried/Equipped, Manage Programs and Manage Upgrades controls. Their **Netrunner - Projects** downtime section has one project slot, requires an HQ **Server Room II**, and always uses **Electronics/Security Tech**. It supports Fabricate, Upgrade, Invention and Repair.

See [TECH project workflow and Journal format](docs/tech-projects.md) for crafting, upgrades, inventions and configurable crafting months.

Medtech workdays and therapy: see [the medical feature and Journal specification](docs/medtech.md).

## Campaign record storage

Payout history, attendance, faction reputation, receipts and pending/completed Humanity actions are now stored in ordinary Journals alongside downtime and HQ data. Character receipts retain acknowledgment dates. Native character resources and Foundry world time remain authoritative; settings hold preferences. See [the data model](docs/data-model.md) and [Journal guide](docs/journals.md).

Character bookkeeping is organized in one **Crew Tools — Character** Journal, with Downtime Log, Active Projects and payout action pages. Active and completed TECH/medical records share a structured lifecycle. See [the data model](docs/data-model.md).

HQ management includes editable improvements, explicit Medbay/Workshop effects, shared IP corrections, and rent setup/payment progress. See [Headquarters](docs/headquarters.md).

Modules can place a shortcut beside an existing one with `hudShortcuts.register(id, button, {after: ownerId})`. Crew Tools gives the shortcut its own slot when the owner is absent and groups the two when both are registered. NETTools uses this to place the Meatspace/NetSpace switch beside the Combat Tools biomonitor.

Players can choose **HUD only**, **Token Controls only**, or **Both** under **Module Settings → HUD → Crew Tools shortcut location**. This per-user setting updates the shortcuts immediately; the calendar remains visible. Both is the default. **Hide Crew Tools HUD** hides the entire HUD and restores the original Foundry logo; token controls follow the shortcut setting.

GMs can use **GM Dashboard → Export Payout to Discord** to select any saved payout and copy its recorded rewards. Historical names, amounts, and pending-roll status come from the ledger; mentions use current Discord links. Exporting never applies rewards again.

## Icon credits

Available to players and GMs under **Module Settings → Pneuma's Crew Tools → Module → Icon credits**. The full [icon credits](static/CREDITS.md) are included as `CREDITS.md` in the distributed module.

Below is the legal stuff, but shout out to the cool people who make art and share it!

## Role icon credits

Hustle role icons use glyphs from [Game-icons.net](https://game-icons.net), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

- **Rockerboy:** [Microphone](https://game-icons.net/1x1/delapouite/microphone.html) by Delapouite.
- **Netrunner:** [VR headset](https://game-icons.net/1x1/delapouite/vr-headset.html) by Delapouite.
- **Tech:** [Auto repair](https://game-icons.net/1x1/lorc/auto-repair.html) by Lorc.
- **Medtech:** [Caduceus](https://game-icons.net/1x1/delapouite/caduceus.html) by Delapouite.
- **Media:** [Newspaper](https://game-icons.net/1x1/delapouite/newspaper.html) by Delapouite.
- **Lawman:** [Police car](https://game-icons.net/1x1/delapouite/police-car.html) by Delapouite.
- **Exec:** [Teacher](https://game-icons.net/1x1/delapouite/teacher.html) by Delapouite.
- **Fixer:** [Shaking hands](https://game-icons.net/1x1/delapouite/shaking-hands.html) by Delapouite.
- **Nomad:** [Jeep](https://game-icons.net/1x1/delapouite/jeep.html) by Delapouite.

The Solo icon uses [Dog Tag from SVG Repo](https://www.svgrepo.com/svg/183279/dog-tag), provided under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). SVG Repo is the listed uploader; no individual artist is identified.

These icons have been modified in color, styling, and/or geometry from their original versions.

## Data & Cleanup

GMs can inspect record sizes and diagnostics, open Journals, export reference copies, and purge completed history with adjustable retention from **Module Settings → Advanced → Manage Data & Cleanup**. Cancellation and reset actions are in a separate advanced section. See [export scope and cleanup instructions](docs/module-data.md). Native character resources require a Foundry world backup.

### Custom downtime activities

GMs can configure named activities under **Module Settings → Downtime → Custom Downtime Activities**. They appear in Spend Downtime’s **Other Activity** section, with one-day buttons or tracked day requirements and optional completion RollTables. Table results support Money, Humanity, Hitpoints and Reputation payout tags. See [Downtime](docs/downtime.md#custom-activities) for syntax and behavior.

## Version branches and releases

| Folder                       | Branch        | Purpose         |
| ---------------------------- | ------------- | --------------- |
| `D:/Git/PneumaCrewTools-v12` | `main`        | v12 maintenance |
| `D:/Git/PneumaCrewTools-v13` | `foundry-v13` | v13 development |

Publish each v13 build as a stable GitHub release with `--latest`. Verify the ZIP and `module.json` before advancing the [v13 feed](https://raw.githubusercontent.com/GMPneuma/PneumaCrewTools/foundry-v13/static/module.json). The packaged manifest must retain that feed URL.

Use `./scripts/deploy-local.ps1 -CheckOnly` to check the local target, or run without arguments to typecheck and build. Only after stopping the matching server, use `-Deploy -ServerStopped` to deploy. Keep separate test worlds. Port relevant v12 fixes from `main` selectively to `foundry-v13`.
