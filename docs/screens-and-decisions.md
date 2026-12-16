# TrackIt — screens and design decisions (canvas; saved from the project Nov 30, 2026, with later changes in docs/status-dec-2.md)

**Where this doc is out of date, docs/status-dec-2.md wins** (138 boards now; fresh start screen 37 removed; kudos, block and report, settings and lapse changes added).

**Terms.** *Version 1* is the app already built (its Do screen). *Version 2* is the redesign on the canvas "TrackIt — fresh-eyes layout and screens" (https://claude.ai/artifact/UZGgKV68iz9Yo6ivTrTFyB). Screens are 390×844 boards, numbered (for example "21b Group goal: progress"). Rich can paste layout details for a board when a slice needs it.

## Structure
- Home is one screen (no Today/Week toggle; see docs/home-version-2.md) · People · the center + button to create a goal · the "J" circle opens You (Past goals, Badges, Learn, Settings). The bottom bar is Home, People, +, J in one pill: identical 44px gray circles with dark line icons, the active tab blue, the profile as the letter "J", a blue dot on People when something is new, no divider. The screen is still called People for now.
- Reflection is a full-screen guided ritual launched from a banner on Home. Maya is a small dismissible comment card on Home that appears only when she has something to say, plus an always-available sparkle button (Ask Maya) at the right end of the week-range row.
- The goal screen has four tabs: Summary, Progress, Steps, Details. **Dec 16:** the normal goal screen has three, Details, Progress, Steps, and opens on Details. No Summary tab and no ellipses (Status on Details covers Change status and Close). Details has no Save: edits save in one call when he leaves the tab, the screen or the app; the share card replaces "Shared with"; "Delete goal" is muted text at the bottom. Progress starts with the big ring ("Tap to log" does what Log progress did) and the three tiles, then the amount card (amount goals) and the calendar. Reflect mode keeps its four tabs as before.
- Plan tab: not decided. The layout has no Plan tab; Plan happens off-cadence at the + button, in the reflection wrap-up, and with Maya's help.

## Color scheme
Light gray background #F3F3F5, white cards, near-black text #0B0B0C, muted gray #6A6A72, lines #E4E4E8, outlines #C9C9CF, inset #EBEBEF. Green = done / on track (#1E9E5A, text #167A47). Blue = in progress, primary actions and people (#3478F6, text #1F5FD6; soft blue for person avatars #CFE0FD, tinted pills and notes #E7F0FE, border #C5D8FB). Amber = behind and the coach (#F2B84B, text #9A6700, tint #FDF3DC). **Purple is reserved for Maya and reflection** (#A99BFF, text #5B4BC4, tint #EFEBFF; reflect mode uses a purple tint: page #F1EFFA, selected tab and Done button #5B4BC4, band #E6E0FF; the Ask Maya sparkle button is a #EFEBFF circle with a #5B4BC4 icon). No red. Rejected: black background, warm cream, black buttons. Fonts: Dec 3: the app uses the iOS system font (not Inter or Space Grotesk). The canvas boards still show Inter and Space Grotesk; follow the boards for size, weight and layout only.

## Screen index
1 Home · 3 Goal (Summary tab) · 4 Reflect hub · 5 People · 6 You
(2 Home: Week was removed; the number is not reused.)
7 Goal: Progress (count goals) · 8 Goal: Steps · 9 Goal: Details · 10 Create goal: weekly (with planned days) · 10b daily · 10c monthly · 11 Closed: why (reasons sheet) · 11b Closed: talk it through with Maya
13 Reflect goal: Summary tab (reflect mode) · 14 Reflect: wrap-up · 15 Reflect: done · 16 Goal achieved (congrats, open steps) · 16b Goal achieved (group goal) · 17 Ask Maya · 18 Ask Maya: wrap-up
19 Partner · 20 Invite a partner · 21 Group (home) · 22 Start a group · 23 Coach: book · 24 Coach: booked
25 Past goals (filters All / Achieved / Closed) · 25a Past goal: closed (read-only) · 26 Badges · 27 Learn · 28 Settings · 29 Settings: Maya · 30 Settings: Notifications
31 Onboarding: screen name (has the "Have an invite code?" link) · 32 Birthday (wheel) · 33 Under 13 · 34 First goal · 35 How it works · 36 Home: welcome back (37 Fresh start was removed)
38 Sign up · 39 Email sign up · 40 Home: empty · 41 Notification ask · 42 Date picker (wheel)
43 Create goal: one time · 43b Create goal: adds up · 44 Create goal: Maya's challenge ("A quick challenge"; reached only on a weak why)
45 Invited: text message · 46 Invited: invite code · 47 Invited: accept (after birthday) · 48 Invited: first goal · 49 Invited: share goals
50 Goal: Progress (amount goal) · 51 Goal: Steps (big goal, two levels) · 52 Step details
53 Home: goal added (toast) · 54 Home: target date reached · 55 "Did you achieve your goal?" sheet
56 Log an amount (sheet) · 57 Goal: Details (one-time goal, with the Progress row) · 58 How is progress measured? (sheet) · 59 Log progress, my estimate (slider sheet over Home)
60 Sharing: my goals · 61 Sharing: who can see this goal (sheet; partners only)
62 Goal: change status (sheet: Active, Achieved, Closed) · 63 All steps checked: mark achieved? · 64 Home: mark a one-time goal achieved? (Dec 16: replaced by the progress sheet with Mark as achieved and Mark as closed)
Variants: 1e Home: goal with no next step · 1f Home: no banner, Maya quiet · 4b Reflect hub, Maya off · 4c Reflect hub: past week (read-only) · 5b People: no partners yet · 9c Details: connect to a group goal (sheet) · 13b Reflect goal, Maya off · 13c Reflect goal: Steps tab · 13d Talk it through with Maya (opener) · 13e second exchange · 13f Maya suggests changes (exchange 4 of 8) · 13g Maya wraps up at the limit (exchange 8 of 8, coach pointer) · 13h Reflect goal: past week (read-only) · 14b Reflect wrap-up, Maya off · 19b Partner: chat · 19c Partner: end partnership (sheet) · 20b Invite: not in contacts · 20c Invite: contacts off · 20d Invite: ask to use contacts (first time) · 20e Invite: turn on Contacts in Settings (sheet) · 21a Group: chat · 21b Group goal: progress · 21c Group goal: who did what · 21d Group: members · 21e Group: settings (admin) · 21f Group goal: who did what, individual progress off · 21g Group: member actions (regular member) · 21g2 Group: member actions (an admin) · 21h Group goal: connect one of your goals (sheet) · 21i Group goal: connected · 21j Group goal: disconnect (sheet) · 22b Group: add the first group goal · 23b Coach: which goal do you want help with · 23c Coach: no call times this week · 24a People: coach call booked · 47b Invited: accept (already has the app) · 47c Invited: join a group
Added later (Dec 2, see status doc): 1g, 1h, 5c to 5g, 18b, 18c, 19d to 19j, 21k to 21p, 28a, 30b, 30c, 65, 65a, 65b, 66, 67, 67a, 68, 9d, 27a, 27b.

## First-run flows
- New user: Sign up (38, or email 39) → Screen name (31) → Birthday (32) → How it works (35) → First goal (34) → Notification ask (41) → Home. Skip for now on the first goal goes to the empty Home (40). Under 13 (33) is a side branch.
- Invited friend: Text message (45) → Sign up → Screen name (31) → "Have an invite code?" (46) → Birthday → Accept (47) → First goal (48) → Share goals (49) → Notification ask → Partner.
- Friend who already has the app: link → Accept (47b) → Share goals (49) → Partner.
- Group invite: the same path as an invited friend, but the Accept screen is 47c (Join group).

## Decisions from Nov 25 (journey 1)
- Sign-up offers email, Apple and Google (Apple requires Sign in with Apple if Google is offered; needs a new native build).
- Order: sign-up, screen name, birthday, How it works, first goal (skippable), notification ask on its own screen.
- Wheel pickers for all dates. Birthday reason: "We use this to keep TrackIt safe and age-appropriate. It is not shared with anyone."
- Under-13 stop: "TrackIt is for people 13 and older. Ask a parent about other ways to reach your goals." No use of the word "habit" in app copy.
- Screen name line: "This is how others identify you. You can change it later."
- How it works copy: "Create a goal and break it down into actionable steps." and "Team up with a partner, a group, or a coach."
- Empty Home: "Add your first goal" / "Tap the + below to get started."
- Create goal: the why sits directly under the name as a finish-the-sentence field ("I want this so that I can…") with Ideas from Maya chips; the type is Repeats, One time or Adds up; optional target date on the wheel; "Add more details" link kept.
- Maya from the first goal: intro line "I'm Maya, your automated assistant. I'll help you set up this goal so it's clear and doable. A strong reason behind it makes it much easier to stick with." The why is encouraged, not required; Skip for now stays.

## Decisions from Nov 25 (journey 2: Create goal)
- Maya's chips are packed to use space (44px tall, 14px side padding, wrapping; endings about four words). The type control sits below the chips as a full-width segmented control. Target date is a slim optional row opening the wheel. All tap targets 44px or larger.
- Goal types: see docs/goal-types.md.
- **Target date on all types.** A repeating goal shouldn't last forever.
- **After Create goal:** strong, blank or borderline why, or Maya Off → the goal is saved and he lands on Home with a "Goal added" toast and a View link (53). Weak why → screen 44 first (the goal isn't saved until he continues); Update my why or Keep it as is saves and lands on 53. Add more details saves the goal first, then opens Details (9).
- **Goal progress views.** Count and repeating goals (7): "This week 2 of 4" dot strip plus a month calendar with a weekly-result pill on the right of each week (green check at or above target, amber below, blue for the current week). Amount goals (50): a progress card ("32 of 50 km", bar, "18 km to go · 5 days left", "This week 12 km") plus the calendar with logged days and weekly totals. No Recent list; we don't keep every data point.
- **Steps: two levels only, "step" and "sub-step."** The word "branch" is never used in the app. A big goal shows all steps and sub-steps on one screen (51); the circle marks done, tapping the title opens the step details (52), and "+ Add a sub-step" sits under each step's sub-steps. Maya appears only on an empty step.
- **Details (9):** Name, Why, Repeats, Target date, Reminders, Shared with, Group goal, and a Status row at the top. "Shared with" is a read-only list of partners with a Change link to the Sharing screen. Group goal shows "Not connected" (or the connected group goal) and opens the connect sheet (9c).
- **Target-date nudge (54, 55):** when a goal's target date arrives, a banner takes the Home banner slot: "[Goal]: target date reached" with Review. It opens the sheet "Did you achieve your goal?" with Yes, I achieved it (→ Goal achieved, 16) and Not yet (→ date wheel to pick a new date). Shows once per target date; if ignored it becomes a line on that goal's Summary tab. If a reflection is also waiting, show the reflection first.
- **Two outcomes, two words:** Achieved (finished) and Closed (stopped). Past goals filters are All / Achieved / Closed.

## Decisions from Nov 25 (journey 3: logging)
- **Tracking lives on whichever goal or step is tracked.** Logged amounts roll up to every parent with the same unit. Repeating steps can't have child steps.
- **Tracked steps show on Home inside their parent goal's card** (parent as a header row, steps under it). List only steps due today or this week. Logging from Home is one tap.
- **The button is "Log progress"** on Summary (3), Progress (7, 50) and the sheet title (56, 59). It appears only on a tracked goal or step, not on the Steps tabs.
- **What the button does:** a count or repeating goal logs in one tap; an amount goal opens the log sheet (56): "Log progress", the goal name, the amount pre-filled and highlighted, a Day row (Today; opens the wheel to log a past day), Done, Cancel; a goal on My estimate opens the slider sheet (59).
- **Undo and past days (decided, not drawn):** tapping a green circle again undoes that log with a quiet confirmation; tapping a day on the Progress calendar opens the same sheet for that day.
- **Self-estimated progress.** Each goal has a Progress setting on Details (57): **Steps done** (default when a goal has steps), **My estimate** (percent he sets, snaps to 5%), or **Amount** (a goal with a unit). Only one source counts at a time. Switching is never destructive. Sheet 58 says "Your steps stay either way." Sheet 59 shows a big percent, "Where do you think you are now?", a slider with a 44px thumb, and Done. No history list, per-update note or progress graph.
- **Reflect is the main place the estimate changes** (Planned this week list shows the slider; a goal on Steps done shows "4 of 10 steps done" with a small "Use my own estimate" link).
- **Button vocabulary.** Done closes a picker or sheet, or finishes a flow. Continue moves to the next onboarding step. A verb plus the thing names an action that matters (Create goal, Close goal, Accept, Join group). Save is only for editing an existing field. Three tiers: a filled button is the main action of the screen; a small pill inside a row or header is an action tied to it; a text link is secondary, optional or a dismiss. A gray button only for a real second choice.

## Decisions from Nov 25 (journey 4: Reflect)
- Goal: a quantitative and qualitative look at the week that ends in actions on next week. Without Maya the user is never asked a question or made to tap a reason; the qualitative part comes from Maya's conversation.
- **Hub (4, 4b):** a comment on top that stays as the reminder of how the week looked (Maya's recap, or a system line such as "Way to go! 7 of 11 done." when she is off), the week's numbers (64% donut, 7 of 11 steps, goals on track, vs prior week, week streak), and Your goals with On target / Behind pills (amber) and a green check once reflected. Rows open the goal in reflect mode. Finish reflection is always available. Week arrows next to the week label; the later arrow reaches the current week even before last week is reflected. **Dec 15:** the current week, not yet reflected, opens as a "This week" progress view (donut, a green status line, "Day N of 7", goal rows with a ring that open the normal Goal screen) with a "Start this week's reflection early" link that switches to the reflection above. Home and this view share currentWeekProgress (partial credit; on track when percent >= finished days / 7).
- **Past weeks (4c, 13h):** a reflected past week can be opened read-only. Kept small: week arrows only, no list of weeks. An unreflected past week opens as the normal reflection.
- **The goal is the unit of reflection,** not the step. Steps are one tap inside.
- **Reflect mode is the real Goal screen** (Summary, Progress, Steps, Details) tinted purple, with a band "Reflecting on Nov 16 to 22", a back arrow, and Done with this goal pinned. Summary adds the comment and Planned this week (results per step, Next week's target stepper, estimate slider for My estimate goals). Steps tab tags the steps planned this week and keeps + Add a step.
- **Maya conversation (13d to 13g):** opener = assessment of the whole goal ending "I'm here to help you reach this goal. What's on your mind?"; free text only; explore several exchanges before proposing; proposal as a Suggested changes card with Accept / Not now (structured so the app can apply it); limit 8 exchanges, wrap-up told at 7, input closed at 8 with a closing message that points to a coach if undecided. One conversation per goal reflected. Example lines on the boards are illustrative; real wording is AI-generated.
- **Wrap-up (14, 14b):** comment, one list "Next week" with all goals and each change beneath (unchanged goals say "No change"), the amber coach card when due, Start something new (Add a goal pill), partner note (Send a note pill), Finish.
- **Coach card in wrap-up:** shown only when he got stuck, tied to the week's result: "Applications landed at 3 of 5 this week. A coach can help you plan the next steps on Get a job." Link: Talk to a coach. Triggers: Maya on = her conversation ended without a decision; Maya off = the goal has been behind two weeks in a row.
- **Week reflected (15):** badge card and Back to Home.
- Softer limit messages: "This chat has wrapped up for now." (reflect) or "This chat has wrapped up. You can chat again tomorrow." (Ask Maya).

## Decisions from Nov 26 (journey 5: partners and sharing)
- **A partnership is two people, and a person can have any number of partners.** Sharing is per goal: a personal goal can go to any number of partners. Personal goals are never shared with a group.
- **People (5, 5b):** Accountability partners list (blue avatar, name, "Sharing 1 goal"); a pending invite is a row with "Invite sent Nov 24" and a Resend pill. Section buttons beside titles: "+ Invite" and "+ Start a group". A "Sharing" pill beside the People title. A kudos banner on top ("Sam finished their 4th run this week" with a "Send kudos" pill). The coach card is compact.
- **Partner (19):** avatar and "Partners since October", Message (filled) and Send kudos (white), What Sam shares (read-only), What you share with Sam (read-only rows, "Change what you share" link), End partnership (text link). 19b chat: "Only you and Sam can see this chat." 19c: "End partnership with Sam?" sheet, Sam isn't notified, Keep partnership filled and End partnership gray.
- **Sharing screen (60, 61):** all sharing is managed here. 60 lists his goals with the partners who see each; 61 is a sheet with a toggle per partner and Done.
- **Inviting (20, 20b to 20e):** first Invite tap shows an in-app ask (20d) before the phone's Contacts prompt. 20 is a contact search with "Send invite to Sam" and "Share an invite link instead". 20b: no match, add a number. 20c: contacts off. 20e: turn on Contacts in Settings. Contacts are never asked for at sign-up.
- **Accept (47, 47b):** "Partners support and push each other, and each of you decides which goals to share."
- Reaction name is "kudos". Purple is for Maya and reflection only; People uses blue.

## Decisions from Nov 26 to 27 (journey 6: groups)
- **Group home (21):** this-week card (61%, 11 of 18 runs, bar, members active, group streak), GROUP GOALS with a pace pill each and "+ Add goal" (admins), Chat and Members rows. Admins get a gear. The chat (21a) is one tap away.
- **Group goal (21b):** tag "Group goal · Saturday runners", this week's total and On track / Behind pill, a bar chart of runs per week, "Who did what", "Your copy", "Connect a goal you already have".
- **Who did what (21c, 21f):** Group total row, then every member ranked by progress with a bar, "2 of 3" or "Done", and days they ran; his row tinted; week arrows. 21f (individual progress off): only his row and the group total.
- **Individual progress is the admin's choice** (21e switch "Share individual progress"; default shared). Everyone is told when they join; nobody is notified when it changes.
- **Members and roles (21d, 21g, 21g2):** Members lists everyone with Admin tags, a + Invite pill, pending invites with Resend, Leave group. An admin taps a member for a sheet (Make admin / Remove admin, Remove from group). Several admins allowed.
- **Start a group (22, 22b), Join (47c).**
- **No personal goals in groups.** The only link between a personal goal and a group is Connect.
- **Connect and disconnect (21h, 21i, 21j, 9c):** the user picks, never matched by the app. While connected, new runs also count toward the group goal; earlier runs count only toward his own goal. Disconnect (21j): your goal goes back to its own name on Home and keeps all your runs; new runs stop counting toward the group goal, runs already counted stay in group totals. Keep connected is the filled button, Disconnect the gray one.
- **Past goals (25):** a group goal that closes or is achieved, or one he leaves the group over, moves to Past goals with a group tag, showing only his own activity.

## Decisions from Nov 27 (journey 7: coach)
- **Goal coach, not life coach.** The app does not say "life coach", "intro" or "intro call". Coaches are trained (and eventually certified; the app says "trained" until the certification exists). Several coaches, so the coach's name is not on the sell screens.
- **People card (5, 5b):** an amber card with an up-arrow icon: "Stuck, slow or just curious? Level up." and "Talk through your next step with a trained Achievement Coach." Button: Book a call. No price shown.
- **Booking (23, 23b, 23c, 24):** 23 header "Level up your goal / 20 minute call · video", pick a day, pick a time, Confirm. 23b: which goal (his goals or "Not sure yet") and an optional "Anything else to add?" box; note "Your coach will see this goal and nothing else: its why, progress and steps." 24: "You're booked", "Call with Brittany" (the name appears only after booking), day, time, goal, Add to calendar, reminder. 23c: "Call times are full this week. New call times open every Monday." with Remind me Monday.
- **After booking (24a):** the People card shows GOAL COACH · CALL BOOKED, the coach's name, time and goal, and a Change time button. The Join call button (10 minutes before) is decided, not drawn.
- **No coach and student chat. No post-call note screen.** Access is by appointment.
- **Teens:** the coach card is hidden for under-18 users.

## Decisions from Nov 28 (journey 8: finish or close)
Full text in docs/journey-8-finish-or-close.md if present, otherwise ask Rich. Summary: one word per ending (Achieved, Closed); `done` becomes `achieved`, add `closed`, close reason, age and progress % at close, and a skipped state for steps. Status is set once, on Details → Status (62), with shortcuts from the Home circle on a one-time goal (64), the all-steps-checked prompt (63) and the target-date nudge (54, 55), where Not yet only dismisses. Achieved (16, 16b) celebrates first, asks what to do with open steps (No longer needed / Already achieved / Leave them, preselected), and offers Share with partners (or the group). Closed (11, 11b) leaves steps untouched, uses six reasons, and offers Maya after a stuck reason. Past goals rows open a read-only detail (25a) with Reopen for closed and achieved goals (makes it Active and opens Details, 9; achieved goals added Dec 4). Home shows a "[Goal]: what's the next step?" row for a step-using goal with no open step (1e).

## Maya's challenge on a weak why (to evaluate once built)
Screen 44, titled "A quick challenge", appears after he taps Create goal when the why is weak. The goal isn't saved until he continues. Maya's purple bubble holds one question written from his goal and why, then one line: "A strong why names something specific you would do, see, or feel. Here are a few ideas." Below are three tappable endings written for his goal, the answer box, then Update my why and Keep it as is.
- **Weak** if it: (1) restates the goal; (2) is generic ("be healthier", "feel better", "have more money"); (3) is only about looks or other people's approval; or (4) is too thin to judge (one or two words, gibberish).
- **Strong** if it names something specific in his life. A strong why gets no comment.
- Maya gets the goal name and the why only, and returns strong, or weak with a reason from the list.
- One challenge per goal; after he updates or keeps his why she doesn't re-judge it. When borderline, she doesn't challenge. A blank why gets no challenge. At level Off she's silent.

## Open items (summary; the full lists were not copied)
Editors for Name, Why and Repeats on Details are not drawn (Save button); units on the amount field; Maya's sub-step suggestion on an empty step; Join call button; coach cancellations; domain for universal links; the app name and the People screen name. Ask Rich when a slice depends on one of these.
