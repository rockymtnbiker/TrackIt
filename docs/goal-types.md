# TrackIt: goal types on the Create sheet (decided Nov 30, 2026)

**Terms.** *Version 1* is the app already built in Cursor. *Version 2* is the redesign on the canvas.

## Version 1: how a goal is built
Every goal is two choices: how often it happens, and how you log it.

**How often:** Once (a one-time goal; stays on Do until marked done, then visible for the rest of that week) · Daily (planned every day) · Weekly (a weekly target; planned days are flexible, any day can still be logged) · Monthly (a monthly target).
**How you log it:** Check it off (each log is a yes, no unit) or Track an amount (each log is a number in a unit: minutes, hours, miles, km, reps, pages, times, or a typed unit).

| How often | Check it off | Track an amount |
| --- | --- | --- |
| Once | Set a percent, then mark it done | One total to reach |
| Daily | 1–12 times a day | A target per week |
| Weekly | 1–21 times a week, plus planned days | A target per week, plus planned days |
| Monthly | 1–60 times a month | A target per month |

A deadline and a why are optional on any of them. A goal can also hold steps (Do logs the steps), and can be shared with a group (the group's copy, or the user's own goal connected to the group's). These are not extra cadence types.

## Version 2: three goal types on the Create sheet
The type control is **Repeats | One time | Adds up**.

### Repeats (Daily, Weekly or Monthly; boards 10, 10b, 10c)
- A repeating goal is two choices: **how often** (Daily / Weekly / Monthly chips) and **how much each day, week or month**, one pattern for all three: a stepper plus a unit field. A unit of "times" (or none) counts; any other unit (pages, miles, minutes, $) measures an amount. So there are six combinations, all on the same sheet.
- Label adapts: "How much each day?" / "each week?" / "each month?". Daily and Monthly boards carry a note under the field: Daily, "Leave it at 1 time for a simple yes or no each day."; Monthly, "Use times to count, or a unit like miles or minutes to measure." (The Weekly board drops its note to make room for planned days; the unit field already reads "times".)
- **Planned days (Weekly only).** An optional row of seven day circles (S M T W T F S, 44px; selected = blue) under the amount, labeled "Planned days (optional). A plan, not a rule: log any day." Board 10 shows Mon, Wed, Fri and Sat selected for "Run 4 times a week". Planned days are flexible in version 1 too: any day can still be logged.
- **Planned days on Home.** A planned day's dot on the goal's 7-dot week gets a **green outline** instead of the standard gray one. The outline stays whether or not the day is logged, so Reflect shows how the plan worked. Details are in docs/home-version-2.md.
- Boards: 10 Weekly (Run 4 times a week), 10b Daily (Read 10 pages a day), 10c Monthly (Save $100 a month). The "why" is filled in on these boards so Maya's idea chips are gone and the Create goal button stays on screen.
- On Home a once-a-day goal is a yes/no circle; an amount goal is the smooth ring with a blue +, with the arc for the period the goal is written in (today, this week, this month). See docs/home-version-2.md.
- Version 1 limits to carry over: counts of 1–12 a day, 1–21 a week, 1–60 a month.
- **Data change:** version 2 must store an amount per day. Version 1 stored "Read 10 pages daily" as 70 a week.

### One time (board 43)
One thing with a finish line, marked done or set by percent (version 1's Once + check it off). Example: Update resume.

### Adds up (board 43b)
- A running total toward a target, logged whenever and in any amount (version 1's Once + track an amount). Fields: How much in total? (number and unit, for example 500 and "$") and the optional target date. Note: "Log any amount, any time. Your progress adds up toward the total." No schedule. Example: Save $500.
- Name: "Adds up" (Rich's wording).
- **Splitting a total into a repeating step:** a person can break $500 into a monthly goal; it lives as a repeating step under the Adds up goal and rolls its amounts up to the parent through the same-unit rule. If he doesn't split it, it stays a single Adds up goal. The Adds up goal has no per-period target of its own.
- On Home an Adds up goal is the smooth ring with a blue +, the arc is the lifetime total, and it becomes a solid green check at the target. The Progress screen's pace tick applies when there is a target date.

## Maya nudge to talk about later
Rich wants to steer people to break a monthly goal into something smaller (for example a weekly step). Maya could offer it, probably at creation and in reflection. Not designed.

## Storage note
Dec 3: daily goals are still saved as weekly with 7 days and amount x 7. Moving to repeat_period = 'day' needs the read mappers (goalTreeApi, communityApi) and group connect updated; do that as a separate slice.

## Not drawn yet / open
- Where he changes the plan for the week after creating the goal (Details, or in Reflect when planning next week).
- Units: free text only, or common units too (pages, minutes, miles, dollars).
- The Details tab's Repeats row and the Repeats editor need the monthly option, planned days and the Adds up type.
- Home examples for a weekly amount goal and a monthly goal are not drawn.
