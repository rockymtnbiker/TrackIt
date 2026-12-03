# TrackIt — Measurable Goal Metrics Spec

Source: Sept 26, 2026 whiteboard session (Write It / Plan It / Track It). Supersedes prior design where they conflict.

**Status (Oct 1, 2026):** All built — amount logging, progress bar + pace, monthly bar, rolling 6-week section, line graph (slice 5e).

**Unified-model note:** "Goal" and "habit" below map onto the single `goals` tree. A habit is any repeating step (planned_days set). The monthly and weekly sections appear on any tracked step that has same-unit repeating steps beneath it, including a repeating step itself. Amounts roll up to every ancestor with the same unit.

## Data foundation
- Unit lives on the step; each entry in `goal_entries` stores only an amount (`value`), one row per step per day (the day's total). (Later changed Oct 15: one row per log; day total = sum of values.)
- Unit picklist: minutes, hours, miles, km, reps, pages, times, plus custom.
- `unit = null` → yes/no step.
- Units must match down a branch for now (conversion later).
- Example: Goal = 3,000 min by July 15. Repeating step = 64 min/week (tentative M/W/Th/Sa).

## 1. Goal-level metrics (detail screen)
- **Progress bar:** total logged ÷ target (e.g., 120 / 3,000 min).
- **Pace tick** on the bar: expected = target × (days elapsed ÷ total days from start to deadline). Calendar days, inclusive.
- **Line graph:** % complete over dates. Solid = actual, dashed = expected pace. Labels: "x% done", "y% ahead/behind" (actual % − expected %).

## 2. Monthly section — pinned to current month
- Single bar: amount completed this month ÷ amount planned this month.
- Planned = weekly target × (days in month ÷ 7), prorated from the start date if it falls mid-month. Month-period steps use their monthly target.
- Does not scroll.

## 3. Weekly section — rolling 6-week window
- Six rows, Sun–Sat, amount per day; per row week total ÷ weekly target = % (can exceed 100%), ✓ when met, ✗ only for completed weeks that missed.
- Summary: average amount and average %.
- Weeks evaluated independently; the pace line still credits surplus.
- Up/down arrows move one week at a time. Back limit: week containing start date (earlier days blank). Forward limit: current week.
- Averaging: current week counts as days elapsed ÷ 7; past windows divide by weeks shown; fewer than 6 weeks since start averages over existing weeks.

## Defaults adopted
- Start date = actual start date, falling back to created date.
- Deadline = target end date. No deadline → bar only, with a hint to add one.

## Build order
1. ✅ Log amount on Today; progress on detail screen.
2. Plan It setup flow + move a planned day — partly covered by tentative planned days on Today.
3. ✅ Pace + ahead/behind %.
4. ✅ Monthly pinned bar.
5. ✅ Rolling 6-week section.
6. ✅ Line graph (slice 5e).
