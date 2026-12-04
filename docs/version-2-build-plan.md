# TrackIt: version 2 build plan (draft, Dec 2, 2026)

Version 1 = the app built in Cursor (Plan, Do, Reflect, Connect; scripted Maya). Version 2 = the canvas redesign (138 boards). **Maya AI is not built; v1 Maya is scripted.** Target for the first version 2 build: TestFlight with hand-picked testers, including coaching (free) and Maya AI. No lawyer needed for that; the lawyer brief gates the App Store release only.

How we work: small slices, one prompt each, tested in Expo Go, then commit, push, eas update (Rich pushes and publishes). Native changes need a new TestFlight build. Use the +test accounts, and double-check SQL: the dev and hosted app share one Supabase database until production is split out.

## Slice order (each slice leaves the app working)

**A. Foundation**
1. Theme file: colors (#F3F3F5 background, white cards, blue, green, amber, purple, no red), type (the iOS system font; see the Dec 3 note in docs/screens-and-decisions.md), radius, spacing. Every later slice uses it. (Rich has the prompt for this; it creates src/theme/ with no visible change.)
2. Navigation shell: bottom bar Home, People, + and the J circle (icons only, one pill). Replaces the Plan, Do, Reflect, Connect tabs. Old screens stay reachable until replaced.
3. Data changes in one migration: status done becomes achieved, plus closed; screen_name (unique, one change per 30 days, word filter); birthdate; icon letters on profiles; fields for goal types (Adds up, per-day amount, planned days); keep goal_targets history.

**B. Sign-up and first goal** (boards 31 to 35, 38 to 42, 45 to 49, 36 welcome back)
4. Sign-up with email plus Apple and Google; screen name; birthdate and age gate (under 13 stop, 13 to 17 safety layer); notification ask on its own screen after the first goal.
5. Invite code entry on the screen-name screen (existing code functions).

**C. Home and goals** (boards 1, 1e to 1h, 10 to 10c, 43b, 53 to 59)
6. Home: week range plus day strip, goal cards with parent header rows, left circle rules, 7 dots, planned-day outlines, group icon.
7. Create sheet: Repeats, One time, Adds up; Daily, Weekly, Monthly with amount per period.
8. Goal screen layers (Summary, Progress, Steps, Details); steps and sub-steps (two levels); progress calendars (count and amount goals).
9. Finish or close a goal: Achieved, Closed, Reopen, past goals, target-date banner.
10. Welcome back message on Home after 12 days away.

**D. Reflect** (journey 4)
11. Reflection hub and ritual without Maya; the Maya conversation versions come in slice 15.

**E. People** (journeys 5, 6, 7, 12)
12. Partners and invites; goal sharing; block, report, unblock everywhere a person or message appears (Apple Guideline 1.2 needs this before the App Store).
13. Kudos (4 types, tied to a win), Home chip, who-sent-what lists, chat line, push.
14. Groups, then the coach card and booking (Cal.com, free during test).

**F. Maya AI** (docs/maya-layer.md)
15. Maya as a Supabase Edge Function calling OpenAI; the key stays server-side (already connected). Build in steps: the Ask Maya sheet with the 8-exchange cap and the 3-a-day limit (18b); Home comment card; weak-why challenge; Reflect conversation; goal-closing talk; Learn video pointers; crisis detection with the fixed crisis screen (18c). Add a monthly spending limit in the OpenAI account.

**G. You and Settings** (journey 9)
16. You: screen name and icon letters, Past goals, Badges, Learn list; Settings (Login, Blocked people, Notifications, Maya level, Help and feedback, Privacy and Terms links, Log out, Delete account).
17. Notifications per journey 11 (nudge rules, lapse push every 8 days up to 5, group daily summary).
17b. Remove version 1 leftovers once slices 11 and 17 are built (added Dec 5): the "Plan (version 1)" and "Reflect (version 1)" rows on You, the Plan tab route and its screens, and the version 1 settings screen (ProfileScreen, which Settings → Notifications opens until slice 17). Check first that nothing else still links to them. Plan has no version 2 replacement (the Plan tab question is still open), so confirm with Rich before deleting it.

**H. Before inviting testers**
18. Separate production Supabase for the production env vars; privacy and terms pages published at a web address; test info updated in App Store Connect.

## Why this order
Foundation first, so each later screen is built once. Home and Create next because testers see them first. Maya AI comes after the screens she speaks in. Block and report come before any real person-to-person testing.

## Open before slice 1
- Confirm that all current users are test accounts, because the status rename and the nav replacement change existing data and screens.
- What is already built for groups and coach booking in version 1, to size slices 14 and 15.
- The separate support email, for Help and feedback and the policy pages.
