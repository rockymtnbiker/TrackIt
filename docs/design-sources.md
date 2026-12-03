# TrackIt design sources and decisions

Where TrackIt's design lives, which source wins when they disagree, and what is still open.
Read this before building a feature. Update it when a decision changes.

## The sources

| Source | What it holds | Status |
|---|---|---|
| [TrackIt — fresh-eyes layout and screens](https://claude.ai/artifact/UZGgKV68iz9Yo6ivTrTFyB) (design canvas) | About 130 numbered screens, grouped by workflow: Home, onboarding, create goal, goal pages, log, Reflect, Maya, finish/close, partners, invites, groups, coach, You/settings, lapse. | **Current.** The source for layout and screen wording. |
| [TrackIt journeys: index](https://claude.ai/artifact/NVJza9enbAyoffBVDQfr9t) (doc) | The 12 user journeys plus the Maya layer, with the canvas screen numbers each one uses. | **Current.** Journeys 1–8 checked against the screens; 9 (Account and settings) is next; 10–12 and Maya not yet. |
| [Maya Job Flow](https://claude.ai/artifact/FeABefxWpw2Giik8GJ7pGP) (sheet) | Tabs: **Job flow** (12 approved paths), **Health flow** (all rows "Needs your OK"), **Reflect with Maya** (R1–R5, mostly Draft), **Full paths (old)**. | **Current.** The source for Maya's exact wording. Build only rows marked Approved. |
| [Maya Discover Flow — Jordan](https://claude.ai/artifact/JedRxq5vSeV2piwHYaHLKD) (doc) | The original Maya design: her persona, Jordan, the Discover and Shape flows, coaching lines, day-2 behavior, how involved Maya is, and reminders. | **Older (Nov 2–3).** Still the reference for Maya's persona, Jordan, involvement levels and reminders. The sheet wins where they differ. |
| [docs/maya-job-flow-spec.md](maya-job-flow-spec.md) | Build spec for the first Maya "Get a job" flow (commit 9ad7ec5, Nov 18). | Implemented. Some wording has since changed in the sheet. |

The journeys index also mentions `claude/trackit-user-journeys.md` for full journey detail. That file is not in this repo.

## Standing decisions

**Maya**
- Maya is an automated advisor, never a real person, and never claims to be one. She sounds warm and direct, like a mentor a few years ahead. She uses short sentences and asks more than she tells. She never lectures, guilt-trips or pushes coaching.
- The first persona we design for is Jordan: 22, a college student with a part-time job who wants a summer internship.
- Every Maya goal setup can be skipped ("Set up on my own"), and cancelling keeps what's saved so far.
- The area question is a single choice.
- The 1–10 importance check stays. At 6 or lower, Maya offers to go back to the area question.
- Age range and the temperature check are asked once, saved to the profile, and editable there. "Under 18" continues for now.
- The coach title is **Achievement Coach**, and the coach is a real person. Maya offers one in the closing script and when someone is stuck during Reflect, and never more than once more at the wrap-up.
- Maya check-in levels are Lots of encouragement, Occasional (the default) and Self-motivated. Reminders are a separate setting from encouragement.
- Reflection day is Sunday by default, and the user can change it.
- Maya's suggestions are only suggestions: the user keeps, edits, removes or adds steps. On a goal page, Maya points to the control and the user makes the change.

**Get a job goals** (Job flow tab)
- Structure: the goal is "Get a job · by [date]". Under it are a repeating "Job search time" step (hours a week) and up to three branches: Decide what kind of job I want → Update resume → Apply and interview. The user starts at the branch that fits where they are in the search.
- "Apply to 5 jobs a week" is a repeating weekly step, measured in applications.
- Date-check thresholds depend on the starting branch: Decide < 2 months, Update resume < 6 weeks, Apply and interview < 3 weeks.
- Any AI-tool step comes with the warning "don't let the AI write it for you".

**Health goals** (Health flow tab, not yet approved)
- No branches. The goal is a weekly times-per-week habit with steps under it.
- Weight is never tracked. Maya gives no calorie targets, goal weights or pace, and says the care line once.
- Manage stress, Quit a habit, Train for a sport or event, and Something else get routed to an Achievement Coach or the user's own prompts.

**Reflect with Maya** (Draft)
- The Reflect tab switches into a "reflect mode" in place, with no separate chat screen. Goal pages open in reflect mode, a pinned Maya card points to fields, and the user does the editing.
- Saved to `weekly_reviews`, the same as reflecting on your own.

## Open questions

- Teen safety for "Under 18": parental consent under state app-store laws, App Store age settings, and rules for chat between adults and teens.
- The Health flow is waiting for Rich's OK.
- Reflect with Maya is a Draft. Open: whether to hide Badges during reflect mode.
- The other areas (Classes and grades, Dating and relationships, Friends and social life, Faith or purpose, Something else) aren't written yet. They keep today's flows.
- Journeys 9–12 and the Maya layer haven't been checked against the screens yet.
- Job flow row 13 (Interviewing, none of these fit) still has the old accountability question and "Your plan is set."
- Maya's intro wording differs between the build spec and the sheet. The sheet is probably newer, but check before changing the app.
