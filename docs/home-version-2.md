# TrackIt: Home in version 2 (decided Nov 30, 2026)

**Terms.** *Version 1* is the app already built (its Do screen). *Version 2* is the redesign on the canvas "TrackIt — fresh-eyes layout and screens". Version 2's Home replaces version 1's Do.

## Navigation (1c adopted)
- Bottom bar (Dec 16: a pill with Home, Progress, People, You, and the + as its own 64pt blue circle to the right; see screens-and-decisions): Home, People, +, and the profile as the letter "J". Every item is the same 44px circle with the same #EBEBEF fill and a 2px dark line icon; the active tab is a blue circle with a white icon; People shows a blue dot when there is something new.
- No divider before the profile. No profile avatar in headers. Icons only, no labels.

## One Home, no Today/Week split
- One screen like version 1's Do. No toggle.
- Top to bottom: week range with earlier/later arrows ("Nov 29 – Dec 5") and the **Ask Ava sparkle button** at its right end (says Coming soon until it is built); the Sun–Sat day strip (selected day in blue); the banner slot (the target-date banner; Dec 16: the reflection banner and the "This week" line moved to the Progress tab); Maya's comment card (only when she has something to say); the goal cards; the bar.
- **The day strip stays,** because people log on inconsistent days and one tap on a day covers every goal. It is shorter than in version 1 (52px cells). Dropped from version 1's header: the "Do" title, the tip line, the "Today" heading and the help icon (help goes to Learn). Pace lines are dropped from Home; pace lives on the goal Summary and in Reflect.
- **Banner and Maya rules.** The reflection banner is not collapsible: it is the one prompt to act on, it clears when the reflection is done, and only one banner shows at a time (the target-date banner shares its slot). Maya's line is a comment: it shows only when she has something to say (Occasional level: first log, streak, week's target hit, goal at risk, return after time away), has an × to dismiss, and clears on its own after the next log or the next day. Ask Ava stays one tap away through the sparkle button (a #EFEBFF circle with a purple sparkle, 44px); until it is built, it says Coming soon. Board 1f shows Home with no banner and Maya quiet.
- **No hero ring on Home.** Better metrics live on Reflect.

## Goal cards
- The goal shown is the active step being worked and tracked. A parent goal shares the card with its steps, listed above them as a header row (icon, bold name, chevron, divider), exactly as in version 1. A goal with no parent has a plain card.
- **Group icon.** A goal that belongs to a group shows the group glyph (the two-people icon, small, gray) right after its name. Each member has his own copy of every group goal on Home with the icon. A group goal he has not connected keeps its own row, named as the group goal; a connected goal shows once, as his own goal under his own name, with the icon.
- **Left circle follows how the goal is written** (version 1's rules, with one change):
  - Hollow circle: a one-time step with no progress. Tap sets a percent (steps of 10) or marks it done.
  - Ring with a number: a one-time step at 1% or more, not done (green arc = percent).
  - Smooth ring with a blue +: anything logged as an amount. The arc is the current total toward the target for the period the goal is written in: today for a daily amount goal, this week, this month, or lifetime for a one-time amount (an Adds up goal). The ring fills fully at the target and the + stays so he can keep logging.
  - Ring split into slices: a weekly yes/no goal with a target of 1 to 7 (one slice per time this week). A goal done several times a day uses the slices for today's doses; a small check means today is logged, not the week.
  - **Changed from version 1:** a daily goal done once a day is a single yes/no circle (a green check when logged, tap again undoes), not a 7-slice ring.
  - Solid green check: a one-time step that is done, or a one-time amount at its target. A repeating step never turns into this check.
- **The 7 dots on the right are the week, unchanged from version 1:** green = finished day, half green = a daily goal with part of today logged, gray = past day with nothing logged, hollow = day ahead, faded = a day that does not count, dark ring around the selected day, "×2" under a dot when logged twice. Drawn in two rows (4 above 3), display only. One-time steps have no dots.
- **Planned days.** On a weekly goal that has planned days, each planned day's dot has a **green outline** in place of the standard gray one. The outline stays whether or not the goal gets logged: a green-outlined gray dot is a planned day that was missed, a green-outlined hollow dot is a planned day still ahead, a green dot without an outline is a day he logged that was not planned. Daily goals and weekly goals with no planned days are not outlined. Not drawn: a day that is both planned and logged (use a thin ring around the filled dot), and a planned day that is also the selected day when logged.
- **Every subtitle names its period** ("5 of 10 pages today", "1 of 4 this week", "Due Dec 24").
- Segments in a ring always mean something; a ring with an arbitrary number of segments is not allowed.

## Create sheet changes behind Home
Full text in docs/goal-types.md. The type control is Repeats | One time | Adds up; a repeating goal picks Daily, Weekly or Monthly and then "How much each day / week / month?"; weekly goals have optional planned days. Boards 10, 10b, 10c, 43b.

## Boards on the new Home layout
1 Home, 1f Home: no banner, Maya quiet, 1e Home: goal with no next step, 53 Goal added toast, 54 Target date reached, 55 Did you achieve your goal? sheet, 59 Log progress (My estimate). Later added: 1g Home: kudos on a goal, 1h Home: who sent kudos (sheet), 36 Home: welcome back.

## Open
- The "×2" mark, undo and "Log another" sheets are described in version 1 but not drawn. How the strip behaves when a past week is selected. Whether a group goal row that is not connected needs its own board. Units on the amount field. How the amount shows on the goal's Details tab and in Reflect. Home examples for a weekly amount goal and a monthly goal.
