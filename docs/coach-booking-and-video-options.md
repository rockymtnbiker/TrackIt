# TrackIt — coach booking and video options (researched Nov 27, 2026)

Why this exists: journey 7 (coach) needs a way to book a 20-minute call and a way to hold it. This compares scheduling tools, video options, and the combinations that do both. Prices and limits were read from vendor and review pages on Nov 27, 2026 and should be re-checked before buying. Related: docs/user-journeys.md (journey 7), docs/screens-and-decisions.md (screens 23, 23b, 23c, 24, 24a).

## Recommendation (launch)
Use **Cal.com free with Cal Video** for the first coach. It is the only combination found that covers both scheduling and video at no cost, Cal.com publishes an Expo WebView example, and Cal Video is powered by Daily, so Daily is the natural next step if the call should later happen inside TrackIt. Treat in-app video as a later upgrade: Daily's React Native SDK needs a native build (not an Expo Go or OTA update).

## 1. Scheduling tools
| Tool | Cost | Fits an Expo app | Video included | Notes for TrackIt |
|---|---|---|---|---|
| Cal.com (free) | Free plan: React and HTML embeds, Cal Video, Stripe payments, workflow automation. Teams $12 per user per month (annual) | Cal.com publishes an Expo app example with its booking page in a WebView | Yes (Cal Video) | A second coach moves Cal.com to Teams, about $12 a month per coach |
| Cal.com Platform (API) | Free up to 25 bookings a month, then $0.99 each; Essentials from $299 a month for up to 500 bookings | Booking flow lives inside your own product under your branding. The React components (Atoms) are a web library, so in Expo you would likely build your own screens against the API (not verified) | Not the point | Overkill for one coach; worth it if many coaches join |
| Calendly | Free; Standard $10 per seat a month, Teams $16 (annual) | Embeds in a mobile app through a WebView | No (connects to Zoom, Google Meet and others) | Scheduling API and webhooks work on the free plan, but only 5 API bookings per user per day. Per-seat fee for each coach |
| Acuity (Squarespace) | Starter $16 a month; flat per plan (not per user), plans differ by number of calendars; about $27 a month for 6 staff | Embeds on any website (WebView in an app) | No (creates Zoom, Google Meet or GoToMeeting links) | Possibly cheaper than per-seat tools once there are several coaches |

## 2. Video options
A 20-minute call with a coach and one person is about 40 participant-minutes. Daily's free tier would cover roughly 250 calls a month.

| Option | Free allowance | After that | Works in the Expo setup | Notes |
|---|---|---|---|---|
| Hosted link (Cal Video, Zoom, Meet) | Free | Free | Yes, opens in the browser | No native build; the call leaves the app |
| Daily | 10,000 free minutes every month | $0.004 per participant minute | Official React Native SDK; Expo needs a config plugin, so a native build is required. A prebuilt call screen is the fastest embed | Cal Video runs on Daily |
| Whereby Embedded | Up to 2,000 participant minutes a month, limited white labelling | Usage-based | Its React Native embed wraps a WebView | Smaller free allowance |
| LiveKit | About 5,000 free minutes (Build plan) | Per minute | Native SDK | Open source; more build work |
| Agora | First 10,000 minutes free each month | Pay as you go | Native SDK | Built for large scale |
| Twilio Video | None | About $0.004 per minute at list price | Native SDK | No free tier |
| Zoom Video SDK | Trial credits | Per-unit prices not publicly displayed | Native SDK | Hard to budget |

## 3. One tool for both
| Combination | Scheduling | Video | Stays inside the app | Cost | Catch |
|---|---|---|---|---|---|
| Cal.com free + Cal Video | Embedded booking page | Cal Video (powered by Daily) | Booking yes; the call opens in a browser | Free; recordings need a team plan | Camera and mic from an iPhone WebView is unverified |
| Cal.com + Daily SDK | Same | Daily call screen in the app | Both | Free tiers cover early volume | Needs a native build. Not verified whether Cal's call rooms can be joined from Daily's SDK; may need our own Daily rooms |
| Cal.com Platform + Daily | Our own screens via API | Daily | Both, fully native | Free to 25 bookings a month, then $0.99 each | Most build work |
| Whereby Embedded + Cronofy | Cronofy and Whereby partner on scheduling plus video | Whereby | Both | Cronofy pricing not found | Sales-led, aimed at SaaS companies |
| meetergo | Built in | Free plan includes video | Has a WebView recipe for native apps | Free tier | Claims are meetergo's own; smaller, EU-focused |
| Calendly or Acuity + Zoom | Yes | Zoom | Booking only | Two accounts to pay for | Two separate tools |

## To verify before building (on a real iPhone)
1. The Cal.com booking page works in a WebView inside the Expo app, and the app learns when a booking is made (the embed's event listener or a webhook).
2. Cal Video's camera and microphone work from the Join call button (fallback: open the link in Safari).
3. Cal.com reminders, webhooks and workflows work on the free plan.
4. A weekly cap on first-call slots (screen 23c, "Call times are full this week").
5. Whether a booking from TrackIt can carry the goal and note from screen 23b to the coach (booking form field or prefilled embed).
6. Later: whether Cal's call rooms can be joined from Daily's SDK, and what the in-app video upgrade costs in build effort.

## When we build it (outline, to settle then)
- Create a Cal.com event type for the 20-minute call with Cal Video as the location; set availability and a weekly cap.
- Embed the booking page in a WebView on screen 23; pass the user's name and the goal (23b) as prefilled fields or notes; the coach sees the goal and note.
- Record the booking in Supabase (user, coach, time, goal, status) from the embed's booking event or a Cal.com webhook, so People can show the booked card (24a) and the Join call button 10 minutes before.
- Add to calendar and reminders from Cal.com; show Change time through Cal.com's reschedule link.
- Teen users: coach card hidden until the lawyer review is done.
- Several coaches: Cal.com Teams (about $12 per coach a month) or Acuity's flat plans; decide when the second coach is real.

## Sources (read Nov 27, 2026)
- Cal.com pricing: https://cal.com/pricing and https://zeeg.me/en/blog/post/cal-com-pricing
- Cal.com Platform pricing: https://cal.com/platform/pricing
- Cal.com Expo WebView example: https://github.com/calcom/expo-web-view-example
- Cal Video (powered by Daily): https://cal.com/blog/what-exactly-is-cal-video and https://cal.com/apps/daily-video
- Calendly embed in a mobile app: https://calendly.com/help/how-to-embed-calendly-in-a-mobile-app.html ; Calendly free-plan API and webhooks: https://community.calendly.com/developer-faq-62/scheduling-api-post-invitees-and-webhooks-now-available-on-the-free-plan-6162
- Acuity pricing: https://acuityscheduling.com/pricing and https://www.meetergo.com/en/magazine/acuity-scheduling-pricing
- Daily pricing and React Native docs: https://www.daily.co/pricing/video-sdk/ and https://docs.daily.co/docs/react-native
- Whereby Embedded: https://whereby.com/information/embedded/pricing and https://docs.whereby.com/reference/react-native-reference/wherebyembed
- Video API comparisons: https://json2video.com/video-api/video-conferencing-api/ and https://www.agora.io/en/pricing/agora-rtc
- Cronofy and Whereby: https://www.cronofy.com/api/markdown/integrations/whereby
- meetergo: https://developer.meetergo.com/docs/recipes/embed-webview
