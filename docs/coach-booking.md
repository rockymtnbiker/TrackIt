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
- The coach card is hidden when profiles.age_range is `under_18`.
- Join call (10 minutes before) opens the Cal Video link in Safari with `Linking.openURL`, not in the WebView.
- Change time opens the reschedule link.

## Build order
1. coach_bookings table and the cal-webhook function, tested with a sample booking.
2. Coach card on People (5, 5b), hidden for under_18.
3. 23b goal and note picker, which creates the pending row.
4. 23 Cal.com WebView (react-native-webview: works in Expo Go, needs a new TestFlight build).
5. 24 booked and 24a booked card, read from the row.
6. 23c "Call times are full this week" (weekly limit on the event type; check this week's slots from an Edge Function).
7. Join call and Change time.
8. Remove the version 1 request sheet (SupportRequestSheet, CoachRequestContext) and point Maya and Reflect at the coach card.
