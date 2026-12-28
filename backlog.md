# Crew Tools backlog

Foundry v13. Keep existing BL numbers stable. See [release history](CHANGELOG.md), [detailed roadmap](docs/ROADMAP.md) and [integration history](ROADMAP.md) for prior decisions.

## High priority - live Foundry verification

- [ ] Confirm Learn Combat appears first in User Settings for new players and disappears only for the player who clicks Done. Verify the gear without Combat Tools.

- [ ] **BL-001, BL-002 - HQ payments and recovery.** Record Actor ownership and HQ Journal permissions. Test a player with and without a connected GM, then restore missing permissions and verify pending contributions settle once. Interrupt deductions, receipts, refunds and rollback. Check the ledger before and after recovery. Test GM review of a missing bill and confirm one bad receipt cannot block another character. See [rent documentation](docs/rent.md).
- [ ] **BL-003 - Shared workflows.** Run payouts, acknowledgments, time advancement, factions, downtime, TECH, Medtech, HQ access and personal rent with a GM and players. Repeat eligible owner actions without a GM. Interrupt inventory changes and Pharma Use Now, Reject and returns. Check readable Journals with the module disabled.
- [ ] **BL-012, BL-013 - Calendar and weather.** Advance Foundry world time across day, night and date boundaries. Verify saved forecasts, GM overrides and player views agree.
- [ ] Check the standalone and Combat Tools HUD shortcuts, player settings and native settings search. Confirm clearing a search restores headings without losing draft edits.

## Design decisions

### Medium priority

- [ ] **BL-007 - HQ improvements.** Choose additional improvements that need mechanical effects. Define requirements, project interactions and costs against the shared HQ IP pool.
- [ ] **BL-008 - TECH upgrades.** Choose upgrades that should change native item data. Define restrictions, progress and delivery behavior for each.

### Low priority

- [ ] **BL-004, BL-005 - History and cleanup.** Decide how to compact protected downtime, HQ IP and billing history without changing balances or losing retry protection. Define how cleanup would coordinate with connected players before relaxing the GM-only session requirement.
- [ ] **BL-006 - Unfinished handoffs.** Decide whether pending work expires. Account for withdrawn doses, inventory and incomplete refunds before cancellation.
- [ ] **BL-009 - Housing fatigue.** Decide which Endurance checks and penalties to automate beyond the existing shortcut. Automatic monthly charges are outside this request.
- [ ] **BL-011 - Low EMP visual effect.** Define the optional Player Hub effect and trigger, or retire the idea. The status button already exists.
