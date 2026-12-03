# TrackIt — consolidated open items (Nov 23, 2026)

Pulled together from the Nov 21 open-items doc and the chats "TestFlight external tester setup" (Nov 21–22), "Chat layout and text scrolling" (Nov 21), and "Branding the app" (Nov 23). Supersedes docs/open-items-nov-21.md. Updated Nov 23 evening. (Old: see docs/status-dec-2.md for where things stand now.)

## 1. Framework and user-journey redesign (next conversation)
- Dropping the Plan tab is a major design change: Plan is the first step of the Plan · Do · Reflect · Connect framework. Not decided. Redesign the framework and Jordan's user journey first, then decide what the app needs.
- Inputs from the declutter chat: Jordan has 4–5 goals, adds a goal when he thinks of it, does little up-front planning. Differentiators: connection, weekly reflection, coaches. Goals stay reorderable (on Do if Plan goes). Name and why get more emphasis. Maya may shrink to four beats (goal made measurable → why → first step → who's in your corner). Steps: a skippable nudge was suggested instead of a rule; no decision.
- Other declutter ideas (not decided): Goal page shows title, why, progress, next step, log button, with "See stats" and "Customize" taps; hide Plan timeframe picker/summary strip, per-goal reminder mode, Maya check-in level, custom units, slider progress, line graph and monthly bar; Reflect as one card with the rest below; move What's coming, Learn, Send feedback into Settings. Get specifics from your son (first impression, where he stopped, what confused him).
- Past goals: add a "closed" status (Mark done / Close this goal, optional "What changed?"), a Past goals screen (Accomplished / Closed, Reopen). Closed goals don't count toward badges or streaks (decided). Not built.

## 2. TestFlight / beta
- Build 1.0.0 (3) submitted to Beta App Review in external group "Beta1" (Nov 21–22). Waiting on Apple. Public link: enable on Beta1 (limit ~50), don't send until approved; not confirmed done. (Dec 2: build 3 shows Approved in Beta1.)
- Test Information saved with demo account and placeholder privacy policy (Google Doc). Replace the placeholder and its contact email before public launch.
- Done Nov 23: first onboarding screen removed; "Create goal" button anchored on guided setup.
- Before real testers sign up: production Supabase (otherwise they share the dev DB). Set APP_DOWNLOAD_LINK once the public link exists.
- Decided: external testing only (skip internal).

## 3. Chat and groups (testing not finished)
- Sender bug: all messages look like they're from the logged-in account. Fix prompt given; check group_messages.sender_id.
- 10-digit number refused: expected if the group has a 13–17, no-age, or "Prefer not to say" member. Check moderation_flags after the 2nd refusal (freeze thresholds 2/day, 3/week, 5/month).
- Spellcheck: last word should autocorrect before Send. Needs a fix on the chat TextInput.

## 4. Sign-up, age and teens
- Choose a screen name at sign-up (decided); drop the later "What should I call you?" question.
- Replace age ranges with a birthdate at sign-up; remove "Prefer not to say". Neutral age screen (don't say "must be 13+" first), block under 13, no retry.
- Teens (13–17): rate app 13+, Apple Declared Age Range API (native, needs a new TestFlight build), keep teen features tight for v1. TX/UT/LA laws apply. Decide on parent-email approval.
- One privacy-lawyer review of age handling and privacy policy before public launch.

## 5. Target market, branding and business
- Target: Gen Z, adult end, 18–29 (Gen Z is born roughly 1997–2012, so ages 14–29 in 2026). Replaces the "20–30" shorthand, the original parent target, and the 18–35 working range. Teens 13–17 are allowed at launch but aren't the target.
- Name: not decided. "Success" is out (registered trademark). Prevail and Attain are out (not interested). Earlier ideas still open: Cadence / Upbeat / Up Tempo, Crucible (club), GAS (your son). Name and domain together; unblocks icon, theme, support email, privacy page. (Dec 2: the app name stays TrackIt for now.)
- Business timing: domain and support email before external testers; LLC and D-U-N-S request start now (both slow); organization Apple account needed to show "Turley Studios" as seller; Apple tax/banking only before charging.

## 6. Still on the launch list
- Production Supabase, privacy policy, lawyer review, App Store listing (name, icon, screenshots), submit by mid-December, live before New Year's.
- Maya: finish the Health flow, one generic path for other areas, or slim Maya per the framework redesign. AI-Maya undecided. (Dec 2: Maya AI is decided for version 2, provider OpenAI, not built yet.)
- Groups: remaining slices (sharing goals, group goals, connecting, collective progress), after the declutter so Connect isn't crowded.
