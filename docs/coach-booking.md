# Coach booking (journey 7): what the code needs

Research and options: docs/coach-booking-and-video-options.md. Screens: docs/screens-and-decisions.md (5, 5b, 23, 23b, 23c, 24, 24a).

## Naming (all copy, emails included)
- The coach's title is "Achievement Coach", capitalized as an official title (all-caps labels such as "YOUR ACHIEVEMENT COACH" stay all caps). Never "goal coach" or "life coach".
- The first call is "Level up" (20 minutes). Follow-ups are "Coaching call" (30 minutes). No "intro", no "free", no price anywhere.
- Coaches are "trained", never "certified".

## Booking page
- Cal.com: https://cal.com/coachbrittany/level-up (20 minutes, Cal Video): the first call, "Level up", always with Brittany during the test launch.
- Follow-ups are their own Cal.com event, "Coaching call" (30 minutes), on the same coach's page: https://cal.com/coachbrittany/coaching-call (FOLLOW_UP_EVENT_SLUG; Rich creates it in Cal.com with the same hidden trackit_ref question and the same webhook). The coach's Cal.com username is COACH_CAL_USERS in src/constants/coach.ts.
- Call lengths live in src/constants/coach.ts (LEVEL_UP_CALL_MINUTES 20, COACHING_CALL_MINUTES 30, next to the event slugs) and must match the Cal.com events; screen 24 says "20 minute call · video" or "30 minute call · video" from them. cal-webhook has its own copy for rows with no end time.
- Shown in a WebView for picking a day and time (screen 23, CoachPickTimeScreen). Everything else is native.
- URL: name, email, trackit_ref and metadata[trackit_ref] (src/lib/calBooking.ts). The WebView stays on cal.com hosts; anything else opens in Safari. The confirmed page is cal.com or app.cal.com with /booking/<uid> in the path (not go.cal.com/booking, the footer's marketing link).
- react-native-webview is in Expo Go; TestFlight needs a native build that includes it. With SHOW_COACH_CARD on everywhere, an OTA update must not reach a native build without it (the Cal.com page would fail).

## What the coach sees
- Only the one goal the person picks on 23b: its name, why, progress and steps, plus the optional note. It is a snapshot taken at booking, not live data.
- "Not sure yet" sends only the note.
- Nothing else in TrackIt. No chat between coach and user, no post-call note.

## Data flow
- 23b (CoachGoalPickScreen) builds the snapshot on the phone (src/lib/coachBookingApi.ts) and calls create_pending_coach_booking(goal_id, goal_snapshot, note, kind), which refuses non-adults and anyone with a booked call that hasn't ended, and replaces the caller's earlier pending rows.
- coach_bookings.kind is 'first' (Level up) or 'follow_up'. The function refuses 'first' with already_had_first_call when the caller has ever had a booked first call, and 'follow_up' with no_first_call unless a booked first call has ended. The server picks the coach: 'brittany' for a first call, the coach of the caller's most recent booked call for a follow-up.
- Snapshot: { name, why (max 1000 characters), progress, steps }. progress is the goal screen Summary's ring figure and first tile, e.g. "3/4 this week · Weeks on target 5 of 8" or "40% progress · Steps done 2 of 5". steps are titles in order, sub-steps indented two spaces per level, skipped steps left out, at most 30. "Not sure yet" sends no snapshot, only the note (max 500 characters).
- The snapshot and note are never put in a URL. The booking page gets only the row id, as the hidden booking question `trackit_ref`.
- The Cal.com webhook to the Edge Function `cal-webhook` is the source of truth. It finds the row by `trackit_ref` and sets status, Cal.com uid, times, the video link and the reschedule link. The WebView's navigation to the confirmed page only moves the app to screen 24 sooner.
- On BOOKING_CREATED the function emails the snapshot to the coach (the organizer's email) with Resend. Subject "New Level up call booked", or for a follow-up "New follow-up call booked" with the line "Follow-up call. Last call: <date>" (the end of the person's previous ended booked call, looked up by user_id). Nothing else from earlier calls goes in the email. The email uses its own Resend key, the Edge Function secret COACH_RESEND_API_KEY, and falls back to RESEND_API_KEY when it isn't set. Safety alerts (_shared/safetyAlert.ts) keep RESEND_API_KEY. Neither key is ever logged.
- Webhook signature: header `X-Cal-Signature-256`, HMAC-SHA256 of the raw body with the webhook secret, lowercase hex (Cal.com source, packages/features/webhooks/lib/sendPayload.ts).

## App rules
- The coach slot on People (CoachCard) shows only for 18_24, 25_34, 35_49 and 50_plus (hidden for under_18, prefer_not and no answer), and only while SHOW_COACH_CARD (src/constants/coach.ts) is on. Since Dec 16 it is `true` in all builds (Expo Go, OTA updates, TestFlight); set it to `false` to hide the card and every coach prompt again. The age rule is unchanged.
- The slot sits under a People section label "ACHIEVEMENT COACH" (same style as "ACCOUNTABILITY PARTNERS"), shown in both states and only when the slot shows.
- The slot has three cards, read from booked rows only (cancelled-only history counts as never had a call; nothing sets status to past, so ends_at, else start + the call length, decides a call has ended):
  - Never had a booked call: the Level up coach card (5), Book a call.
  - A booked call that hasn't ended, first or follow-up: the booked card (24a, label "CALL BOOKED"). No booking can be started.
  - Booked calls that have all ended: the "your coach" card, label "YOUR ACHIEVEMENT COACH", the coach's first name, "Last call: <Tue, Dec 16>" (the latest ended call) and a filled "Book your next call" button.
- Book your next call opens 23b for a follow-up: header "Coaching call", the last call's goal chosen if it is still an active personal goal (any other goal or Not sure yet can still be picked), same snapshot and note rules. Continue saves a 'follow_up' pending row, then the Cal.com coaching-call page (header "Coaching call", also on Change time for a follow-up) with the same URL params. It skips the full-week check (23c is for Level up only). Join call, Change time and screen 24 work as for the first call.
- Continue (23b) and Done (24) are the last items in their scroll content, with bottom padding that clears the floating bar (none needed while the keyboard is open, when the bar hides; see useKeyboardOpen). The Cal.com page ends above the bar. 23b also keeps Continue off when a call is booked. Re-read on each People focus.
- Screen 24 (CoachBookedScreen) and 24a show the coach's name (COACH_NAMES by coach_slug; the name appears only after booking), the time in the phone's time zone ("Wed, Dec 16 · 7:00 PM MST") and "About: <goal name or Not sure yet>". The app reads only the snapshot's name.
- While the call is booked and more than 10 minutes away, the booked card (24a) shows under "About:" the line "Your link to join will appear here 10 minutes before the call."
- From 10 minutes before the start until the call's end, that line becomes a filled "Join call" button that opens video_url in Safari (nothing shows if video_url is empty). After the end the slot becomes the "your coach" card. A timer on People re-checks at each change, so this happens without leaving the screen.
- Join call (10 minutes before) opens the Cal Video link in Safari with `Linking.openURL`, not in the WebView.
- Change time (CoachChangeTimeScreen) opens the row's reschedule_url, https://cal.com/reschedule/{uid}, in the same Cal.com WebView as screen 23 (CalPage). That is the link Cal.com's own emails use (packages/lib/LinkBuilder.ts); Cal.com redirects it to the call's own event page (Level up or coaching-call) with rescheduleUid. When the confirmed page appears, the app polls the row every 2 seconds for up to 15 for a new starts_at (or a cancel), then returns to People. Cancelling is only on Cal.com's page; there is no in-app cancel.
- Full week (23c, CoachWeekFullScreen): Book a call first calls coach_week_full(LAUNCH_COACH_SLUG). True opens 23c ("Call times are full this week." / "New call times open every Monday." / Done back to People) instead of 23b. A failed check lets him continue to 23b (Cal.com enforces the real limit).
- coach_week_full counts the coach's booked Level up rows (kind 'first'; follow-ups are a separate event with their own limits) starting this week, Monday 00:00 to Monday 00:00 America/Denver, against 10. Brittany's Cal.com event: 10 per week, 4 per day, 1 day minimum notice. The limit lives in three places that must match: Cal.com, c_weekly_limit in the function, COACH_WEEKLY_LIMIT in src/constants/coach.ts (with LAUNCH_COACH_SLUG and COACH_NAMES).
- When booking starts from Ava's goal-saved screen (docs/ava-goal-chat.md), its returnTo sends every end of the flow (Done, Back, 23c) to Home or Wrap up instead of People, unless he leaves by the bottom bar (src/lib/useReturnAfterBooking.ts).
- One way in: startCoachBooking(goalId?) (src/lib/startCoachBooking.ts), used by the People card's Book a call and Book your next call and by every coach prompt. A booked call that hasn't ended: People. A call has ended: 23b "Coaching call" with goalId preselected when it is an active personal goal, else the last call's goal. Otherwise: the full-week check (23c), then 23b "Level up" with goalId preselected. 23b takes preselectGoalIds and picks the first active one.
- Coach prompts outside People (Maya's closing "Talk with an Achievement Coach", the Reflect hub coach line and link, the Reflect goal card's coach link and chip, and the "Not sure" chip's booking) render only when useCoachAvailable() is true: SHOW_COACH_CARD on and a known adult age_range, the same rule as the card. Otherwise they don't render and leave no gap. Maya's closing hides the offer during onboarding too (People isn't open yet). Reflect prompts pass their goal; Maya's closing passes the goal just saved. Tapping a Reflect prompt marks the reflection "Asked to talk with an Achievement Coach."
- Text that names the coach outside the booking flow has a no-coach version for anyone useCoachAvailable() is false for (under 18, no age range, booking off): the Reflect "Not sure yet" reply ("That's normal. You don't have to know yet.", no booking), the How it works Connect card ("…Invite an accountability partner or chat with Maya anytime."), and the Learn video "Partners and groups". Past reflection lines (WeeklyReflection history) are left as recorded. No push or user email mentions the coach.
- Add to calendar, a local reminder, "Remind me Monday", a "How did it go?" push after a call and a coach picker are not built.

## Build order
1. coach_bookings table and the cal-webhook function, tested with a sample booking.
2. Coach card on People (5, 5b), hidden for under_18.
3. 23b goal and note picker, which creates the pending row.
4. 23 Cal.com WebView (react-native-webview: works in Expo Go, needs a new TestFlight build).
5. 24 booked and 24a booked card, read from the row.
6. 23c "Call times are full this week" (weekly limit on the event type; check this week's slots from an Edge Function).
7. Join call and Change time.
8. Remove the version 1 request sheet (SupportRequestSheet, CoachRequestContext) and point Maya and Reflect at the coach card. Done Dec 15: support_requests and its data are kept (read only, for the Reflect coach line's 30-day rule); my_connections coach rows are untouched.
9. Turn the card on (Dec 16): SHOW_COACH_CARD is `true` in all builds. Checked every SHOW_COACH_CARD and useCoachAvailable use: under 18, prefer not to say and no age range still see no card, prompt or coach mention. No coach test screens, temporary text or private-data logging was dev-only.
