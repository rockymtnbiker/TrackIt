# Coach booking (journey 7): what the code needs

Research and options: docs/coach-booking-and-video-options.md. Screens: docs/screens-and-decisions.md (5, 5b, 23, 23b, 23c, 24, 24a).

## Naming (all copy, emails included)
- The coach is an "achievement coach". Never "goal coach" or "life coach".
- The first call is "Level up". No "intro", no "free", no price anywhere.
- Coaches are "trained", never "certified".

## Booking page
- Cal.com: https://cal.com/coachbrittany/level-up (20 minutes, Cal Video).
- Shown in a WebView for picking a day and time (screen 23, CoachPickTimeScreen). Everything else is native.
- URL: name, email, trackit_ref and metadata[trackit_ref] (src/lib/calBooking.ts). The WebView stays on cal.com hosts; anything else opens in Safari. The confirmed page is cal.com or app.cal.com with /booking/<uid> in the path (not go.cal.com/booking, the footer's marketing link).
- react-native-webview is in Expo Go; TestFlight needs a new native build for it.

## What the coach sees
- Only the one goal the person picks on 23b: its name, why, progress and steps, plus the optional note. It is a snapshot taken at booking, not live data.
- "Not sure yet" sends only the note.
- Nothing else in TrackIt. No chat between coach and user, no post-call note.

## Data flow
- 23b (CoachGoalPickScreen) builds the snapshot on the phone (src/lib/coachBookingApi.ts) and calls create_pending_coach_booking, which refuses non-adults and anyone with a booked call that hasn't ended, and replaces the caller's earlier pending rows.
- Snapshot: { name, why (max 1000 characters), progress, steps }. progress is the goal screen Summary's ring figure and first tile, e.g. "3/4 this week · Weeks on target 5 of 8" or "40% progress · Steps done 2 of 5". steps are titles in order, sub-steps indented two spaces per level, skipped steps left out, at most 30. "Not sure yet" sends no snapshot, only the note (max 500 characters).
- The snapshot and note are never put in a URL. The booking page gets only the row id, as the hidden booking question `trackit_ref`.
- The Cal.com webhook to the Edge Function `cal-webhook` is the source of truth. It finds the row by `trackit_ref` and sets status, Cal.com uid, times, the video link and the reschedule link. The WebView's navigation to the confirmed page only moves the app to screen 24 sooner.
- On BOOKING_CREATED the function emails the snapshot to the coach (the organizer's email) with Resend.
- Webhook signature: header `X-Cal-Signature-256`, HMAC-SHA256 of the raw body with the webhook secret, lowercase hex (Cal.com source, packages/features/webhooks/lib/sendPayload.ts).

## App rules
- The coach slot on People (CoachCard) shows only for 18_24, 25_34, 35_49 and 50_plus (hidden for under_18, prefer_not and no answer), and only while SHOW_COACH_CARD (src/constants/coach.ts, now `__DEV__`) is on.
- The slot sits under a People section label "ACHIEVEMENT COACH" (same style as "ACCOUNTABILITY PARTNERS"), shown in both states and only when the slot shows.
- The slot is the coach card (5) unless the user has a booked call that hasn't ended (ends_at, else start + 20 minutes); then it is the booked card (24a, its own label "CALL BOOKED"), and Book a call can't be reached.
- Continue (23b) and Done (24) are the last items in their scroll content, with bottom padding that clears the floating bar (none needed while the keyboard is open, when the bar hides; see useKeyboardOpen). The Cal.com page ends above the bar. 23b also keeps Continue off when a call is booked. Re-read on each People focus.
- Screen 24 (CoachBookedScreen) and 24a show the coach's name (COACH_NAMES by coach_slug; the name appears only after booking), the time in the phone's time zone ("Wed, Dec 16 · 7:00 PM MST") and "About: <goal name or Not sure yet>". The app reads only the snapshot's name.
- While the call is booked and more than 10 minutes away, the booked card (24a) shows under "About:" the line "Your link to join will appear here 10 minutes before the call."
- From 10 minutes before the start until the call's end, that line becomes a filled "Join call" button that opens video_url in Safari (nothing shows if video_url is empty). After the end the slot is the coach card again. A timer on People re-checks at each change, so this happens without leaving the screen.
- Join call (10 minutes before) opens the Cal Video link in Safari with `Linking.openURL`, not in the WebView.
- Change time (CoachChangeTimeScreen) opens the row's reschedule_url, https://cal.com/reschedule/{uid}, in the same Cal.com WebView as screen 23 (CalPage). That is the link Cal.com's own emails use (packages/lib/LinkBuilder.ts); Cal.com redirects it to the Level up page with rescheduleUid. When the confirmed page appears, the app polls the row every 2 seconds for up to 15 for a new starts_at (or a cancel), then returns to People. Cancelling is only on Cal.com's page; there is no in-app cancel.
- Full week (23c, CoachWeekFullScreen): Book a call first calls coach_week_full(LAUNCH_COACH_SLUG). True opens 23c ("Call times are full this week." / "New call times open every Monday." / Done back to People) instead of 23b. A failed check lets him continue to 23b (Cal.com enforces the real limit).
- coach_week_full counts the coach's booked rows starting this week, Monday 00:00 to Monday 00:00 America/Denver, against 10. Brittany's Cal.com event: 10 per week, 4 per day, 1 day minimum notice. The limit lives in three places that must match: Cal.com, c_weekly_limit in the function, COACH_WEEKLY_LIMIT in src/constants/coach.ts (with LAUNCH_COACH_SLUG and COACH_NAMES).
- Add to calendar, a local reminder and "Remind me Monday" are not built.

## Build order
1. coach_bookings table and the cal-webhook function, tested with a sample booking.
2. Coach card on People (5, 5b), hidden for under_18.
3. 23b goal and note picker, which creates the pending row.
4. 23 Cal.com WebView (react-native-webview: works in Expo Go, needs a new TestFlight build).
5. 24 booked and 24a booked card, read from the row.
6. 23c "Call times are full this week" (weekly limit on the event type; check this week's slots from an Edge Function).
7. Join call and Change time.
8. Remove the version 1 request sheet (SupportRequestSheet, CoachRequestContext) and point Maya and Reflect at the coach card.
