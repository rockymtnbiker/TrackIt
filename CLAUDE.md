@AGENTS.md

# TrackIt: working rules for Claude Code

TrackIt is a goal tracker by Turley Studios (Expo SDK 58, React Native, TypeScript, Supabase). Rich is a solo founder and builds in small slices, tested on his iPhone in Expo Go and TestFlight.

## What we are building
**Version 1** is the app already in this repo (tabs Plan, Do, Reflect, Connect; scripted Maya). **Version 2** is the redesign. Version 2 replaces the tabs with a bottom bar (Home, People, +, and the profile circle "J") and a new Home that replaces the Do screen. Maya AI is NOT built yet: version 1 Maya is scripted.

Read these before starting any slice (they live in docs/):
- docs/version-2-build-plan.md: the slice order. Start here.
- docs/screens-and-decisions.md: every screen and design decision (the canvas screen numbers such as 1, 10b, 21c are referenced there).
- docs/home-version-2.md and docs/goal-types.md: Home and the Create sheet.
- docs/maya-layer.md: how Maya behaves.
- docs/status-dec-2.md: where things stand; wins over older docs where they differ.
- docs/design-sources.md and docs/maya-job-flow-spec.md: older reference.
The design canvas is online ("TrackIt — fresh-eyes layout and screens"). Rich will paste layout details for a screen when a slice needs them; ask him for the screen number if the docs are not enough. Do not guess a layout.

## How to work
- Work directly on main in C:/Users/Richard/TrackIt. Rich is the only developer: don't create branches or worktrees. If a session starts in a worktree, move to that folder before changing anything.
- One slice per prompt. Keep each slice small, leave the app working, and keep `npx tsc --noEmit` clean.
- Primary buttons (Continue, Create goal and the like) are the last item inside the scrolling content, with bottom padding that clears the floating bar (useFloatingTabBarHeight); never pin them above the bar or the keyboard.
- Use the theme tokens in src/theme (colors, space, radius, tap, fonts, text) for all new UI. Do not hardcode colors in new code. Minimum tap target 44.
- Fonts: Dec 3: the app uses the iOS system font (not Inter or Space Grotesk). The canvas boards still show Inter and Space Grotesk; follow the boards for size, weight and layout only.
- End each prompt with a clear commit message: commit locally, and push only when Rich says. Never run eas; Rich does that.
- Per-feature decisions live in docs/ (for example docs/coach-booking.md); read the one for the feature before changing it.
- Do NOT run SQL against Supabase. Write migrations to supabase/migrations/ and give Rich the link; he runs them in the dashboard. Dev and hosted apps share one database, so be careful with anything that changes or deletes data. Check the live Table Editor, not only the migration files, when unsure of the schema.
- Native changes (new native libraries, Apple sign-in, Declared Age Range) need a new TestFlight build, not an OTA update. Say so when a slice needs one.
- Windows PowerShell: run git commands on separate lines (no &&).
- Never put API keys in the app. The OpenAI key lives only in a Supabase Edge Function secret.

## Reporting to Rich
- Never print SQL in the chat. Write it to the migration file, give Rich the link, say in one or two lines what it changes, and warn him if it deletes or overwrites data.
- Don't print file contents or diffs unless Rich asks.
- Keep end-of-task reports to 5 lines: what changed, the commit, what Rich needs to run, and what to test. Questions for Rich and errors don't count toward the 5 lines: list them separately below the report, each as short as possible.

## App copy rules
- Never use the word "habit" in app copy. Say "reach your goals".
- Goals end as Achieved or Closed (not "done" or "complete").
- No red anywhere. Purple is only for Ava and reflection.
- The assistant is named Ava in everything users see, set by the MAYA_NAME constant (supabase/functions/maya-goal/instructions.ts); app screens write "Ava" directly. "Maya" remains only in internal names (maya-goal function, maya_crisis_flags table, MAYA_MODEL secret, route names) and in older docs.
- Ava is described as an AI assistant, never as a person.
- The coach's title is "Achievement Coach", capitalized (never "goal coach" or "life coach"); coaches are "trained", never "certified".
