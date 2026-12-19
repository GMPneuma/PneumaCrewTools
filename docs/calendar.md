# Campaign calendar

## Using it

The blue city-clock display shows the current Foundry world date to players and
GMs. Opening the display leaves the world clock at its current time.

Click the HUD date or focus it and press Enter or Space to open the Campaign
Calendar. It shows six days from yesterday through four days ahead and
highlights today's card. A divider separates each date heading from its Day
and Night forecasts in your selected temperature unit. The HUD docks above the
scene controls in Foundry's left column.

Choose **Edit Date** to open the month grid. Use the arrows to browse months
or select a month and enter a year. The editor uses your **Window** style.
When you select a different day, an outline marks the current campaign date.
Dots mark holidays. Hover over a dot
to see the holiday name. Click a day or use the arrow keys, then choose **Set
Date** to apply it. Browsing leaves the clock unchanged.

**Advance Days** adds a positive whole number of days to the current campaign
date and preserves the time of day. It ignores any unconfirmed selection.

Players see the date without editing controls. When multiple GMs are connected,
the active GM with the lowest Foundry User ID handles writes. Controls update
when GMs connect or disconnect. Date changes are queued to avoid conflicting
operations within that GM's client.

New payout forms default to the campaign date. If the calendar is unavailable,
they fall back to the existing last-payout-date preference. Existing payout
records and dates already entered in a form are not changed.

Calendar changes do not award downtime, charge rent, or renew lifestyles.

## Campaign weather

The first active GM's client generates missing dates when the world loads or
the campaign date changes. Forecasts are stored per world date and shared with
players. Opening the calendar never advances the clock.

The starter tables are in **Roll Tables > CrewTools Weather**. There are four
seasonal condition tables and four seasonal temperature tables, all using
`1d60`, plus `1d20` Night Change and `1d90` Rare Weather tables. Edit their
results and ranges directly, or choose replacement world tables under
**Module Settings > Pneuma's Crew Tools > Calendar Weather**.

Each seasonal condition roll preserves the reference odds for the broad
conditions. The entries within a category add variety while keeping its
total range. For example, December through February uses 20 of the 60 results
for overcast conditions.

| Months | Clear | Light precipitation | Overcast | Heavy precipitation | Rare |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dec–Feb | 10 | 10 | 20 | 10 | 10 |
| Mar–May | 10 | 20 | 10 | 10 | 10 |
| Jun–Aug | 20 | 10 | 20 | 0 | 10 |
| Sep–Nov | 20 | 10 | 20 | 0 | 10 |

The first active GM's client upgrades stock starter odds in place. The Rare
Weather upgrade preserves replacement images on existing rows. Tables with
custom odds and saved forecasts keep their values.

Use named text results. Set a result's image in Foundry to use that artwork
on forecast cards. Forecasts save the selected image with their conditions.
Replacing a result's image affects future rolls. To refresh the image on an
already saved period, open **Weather & Holidays**, select the condition again, and save.
An optional separate `Icon: fa-cloud` line provides a fallback when the
result has no image. Other result description text appears on hover. The
seasonal result **Roll rare weather** uses the Rare Weather table. Night
Change recognizes **Hold**, **Ease**, and **Reroll**, or can return a condition
directly. Rare weather is shown in amber with its description on hover.
The rare table uses the event names from [Night City Weather](https://rtalsoriangames.com/wp-content/uploads/2021/07/RTG-CPR-NightCityWeather.pdf#page=3)
and Crew Tools descriptions. Its nine event categories have equal odds.
Lightning is split into Dry lightning and Deadly Thunderstorm. The
temperature extreme uses Cold Snap at a daily midpoint of 60°F or below, or
Heat Wave above that point. The midpoint comes from the independently rolled
high and low band and the shared daily temperature shift.

Crew Tools updates matching names on its existing Rare Weather table and
saved forecasts. That update preserves the result IDs, descriptions,
artwork, and temperatures.
The starter results use local PNGs from the Meteocons Fill set. The first
active GM's client fills blank and stock-dice thumbnails on existing starter
weather results. A held condition uses its original artwork for both periods.
Meteocons artwork is by Bas Milius, distributed under the MIT license with the
module. The bundled PNGs were rendered from `@meteocons/svg-static` 0.1.0.

Each new date gets a separate roll on its seasonal temperature table. The
result gives a base daytime high and nighttime low. A shared `2d8 - 9` shift
and an independent `1d6 - 1d6` adjustment for each period add variation.
Choose **Weather Temperature Unit** in **Module Settings > Pneuma's Crew Tools**
to display Fahrenheit or Celsius. This is a per-user preference. The four
seasonal temperature tables show both units. Crew Tools still reads the
Fahrenheit value for forecasting, so existing custom lines such as `High: 56`
and `Low: 44` work. A dual-unit line can read `High: 56 °F (13 °C)`.

The first active GM can open **Weather & Holidays** beside **Edit Date**.
Each of the six forecast dates has separate Day and Night controls for
conditions and temperature. The holiday manager below the forecast covers
all dates. Choose **Add Holiday**, enter a date, select an icon and enter the
holiday name. Each date can have one holiday. **Save Changes** applies both
weather and holiday edits. The standalone manager is still available under
**Module Settings → Pneuma's Crew Tools → Calendar Holidays**.

## Compact Crew Tools HUD

The Crew HUD **Scenes** button opens Foundry's scene navigation below the HUD
and beside the scene controls. Foundry supplies the menu's layout and styling.
Turn off **Replace Foundry Map Control Button** to restore Foundry's own
button and menu position for your user.

The docked HUD shows the month and day on the left (for example, **Nov 21**) with the four-digit year underneath. Month/day text is 26px; the year is 12px. A single 23px Player Hub icon sits to the right. It uses the attention color when payout acknowledgments or unspent downtime need attention; its tooltip shows the counts.

Players see their own payout status and unspent days across owned characters; GMs see crew totals. Only module Journal changes refresh status. An unreadable downtime ledger is shown as unavailable, while known waiting payouts still light the icon.

The HUD retains its 132px by 70px metal/glass frame and 10px gap to scene controls. An extra 8px of top padding moves the date and icon down together. The date remains passive and the icon opens the Player Hub. No additional HUD data is stored.

Appearance settings now include HUD Icon Color and HUD Attention Color, using the same native color-picker framework as the date text.

## Simple Calendar Reborn

Use Reborn's **Gregorian** preset. In its **General Settings**, set **Game World
Time Integration** to **Third Party Module**. This makes Reborn follow the Foundry
clock and disables its date controls. Set dates in Crew Tools.

## World time and older campaigns

Crew Tools reads Foundry world time as seconds since **January 1, 1970 at
midnight UTC**, matching Reborn's Gregorian preset. All worlds use the same
starting date. Each day lasts 86,400 seconds. Foundry's native calendar display
can show a different date.

**Upgrading an older world** leaves the clock and timers untouched. If the date
looks wrong, the GM can open **Edit Date**, select the intended campaign date,
and click **Set Date** once. Check active timers and effects before a large
date change. Setting the date moves the shared world clock, and other modules
can react to the change.

External changes update the display through Foundry's time hook. Reconnecting
reads the current clock. Crew Tools stores no separate current date or offset.

Setting a date sets midnight. Advancing days preserves the existing time within
that day, although the UI displays only the date. UTC arithmetic avoids changes
caused by the client's timezone or daylight-saving time.

## Module API

```js
const calendar = game.modules.get("pneuma-crewtools").api.calendar;
calendar.getDate(); // YYYY-MM-DD derived from world time
calendar.open(); // GM form
await calendar.setDate("2077-06-15"); // active GM only
await calendar.advanceDays(3); // active GM only
```

## Validation

`pnpm test` covers date boundaries, invalid dates, UTC arithmetic, the native
component contract, and existing payout execution/rollback behavior.
`pnpm check` type-checks the project and builds `dist`.

The optional `node scripts/test-calendar-browser.mjs` suite uses Playwright with
headless Microsoft Edge and real DOM parsing. Playwright must be resolvable
through Node, for example through NODE_PATH. Mock Foundry services cover clock
reads/writes with Journal access disabled, permissions, queued advances, failures,
Unix time conversion, the one-time GM date correction, and date controls.

Live checks are pending for GM/player synchronization, form rendering, and HUD
placement in a Foundry v13 Cyberpunk RED world.

## API references

- [v13 GameTime](https://foundryvtt.com/api/v13/classes/foundry.helpers.GameTime.html)
- [CalendarData](https://foundryvtt.com/api/v13/classes/foundry.data.CalendarData.html)
- [TimeComponents](https://foundryvtt.com/api/v13/interfaces/foundry.data.types.TimeComponents.html)

## Appearance settings

Module Settings > Pneuma's Crew Tools > Appearance: Calendar Font Color provides a native color picker. The default is Biomonitor blue (#b8efeb), matching the Combat Tools Biomonitor HUD. The former default aqua (#7fffea), if saved for your user, is updated to the Biomonitor text color on startup; other custom colors are retained. Saving applies immediately. Foundry saves this preference for your user in this world.

Future UI color options belong in the UI_COLORS registry in src/ui-appearance.ts. Each entry defines its setting key, label, hint, default six-digit hex color, and CSS custom property. Registration, color pickers, validation fallback, and immediate application are shared. Calendar styles consume --pneuma-calendar-font-color.

Use **Reset HUD Colors to Defaults** in the HUD settings group to restore the calendar font, shortcut icon, and attention colors for your user. The reset saves and applies immediately and updates all three color pickers.

## Calendar theme hooks

Apply CSS custom properties to `.pneuma-campaign-calendar` to skin only the
popup. The HUD and popup also accept the shared frame properties on a common
ancestor. Values set on the popup take precedence over inherited values.

All properties in the following table use the prefix `--pneuma-calendar-`.

| Area | Property suffixes |
| --- | --- |
| Shared frame | `frame-background`, `frame-border`, `frame-shadow`, `accent`, `font-color` |
| Popup frame | `frame-padding` |
| Header and date button | `header-background`, `button-background`, `button-hover` |
| Cards | `card-background`, `card-border`, `card-radius`, `card-padding`, `card-min-width`, `card-gap`, `section-gap` |
| Current date | `today-background`, `today-label-color`, `accent` |
| Typography and holidays | `font-family`, `muted-color`, `holiday-color` |
| Weather | `weather-divider`, `period-gap`, `day-background`, `night-background`, `day-icon-color`, `night-icon-color`, `special-color` |
| Weather sizing | `weather-icon-size`, `weather-temperature-size`, `weather-label-size`, `weather-edit-size` |

Target `.pneuma-week-header` for the date toolbar,
`.pneuma-week-manage-date` for the GM date button, `.pneuma-week-close` for
the close button, and `.pneuma-week-day` for a card. Today's card carries
`aria-current="date"`. Within each card,
`.pneuma-week-weekday`, `.pneuma-week-date-label`, and `.pneuma-week-holiday`
identify the weekday, date, and holiday icon. Weather periods expose
`data-weather-period="day"` or `data-weather-period="night"` on
`.pneuma-week-weather-period` and separate hooks for the
`.pneuma-week-weather-label`, `.pneuma-week-weather-icon`, and
`.pneuma-week-weather-condition`, `.pneuma-week-weather-temperature`,
and `.pneuma-week-weather-edit`. Periods with rare weather carry
`data-weather-special`.
Bundled illustrations also expose `.pneuma-week-weather-art`. The day and
night icon color properties apply to fallback glyphs, and the icon size
property applies to both artwork and glyphs.
