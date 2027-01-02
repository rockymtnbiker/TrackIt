# Group goal drafts (Dec 31, 2026)

An admin can work on a group goal before the group sees it. Migration: `supabase/migrations/20261231120000_group_goal_drafts.sql`.

- **Add a group goal** ends with **Publish** and **Save draft**. A draft opens from the group's Overview (gray Draft pill, "Only you can see this") with every field editable, the kind of goal included, plus **Delete draft**.
- **Who sees a draft:** only the admin who created it, even when everyone is an admin. If they stop being an admin it is hidden until they are one again. It is deleted when they leave or are removed, and with the group or their account.
- **How it is kept apart:** drafts are rows in `group_goal_drafts`, not `group_goals`. Copies, connecting, totals, pace, streaks and pushes only read `group_goals`, so none of them needs a draft check. Keep it that way: never put an unpublished goal in `group_goals`.
- **Publish** runs `create_group_goal`: members get copies and counting starts that day.
- **"<group> has a new goal"** (migration `20261231130000_group_goal_new_push.sql`): publishing, from Add or from a draft, queues a push for every other member, sent 5 minutes later. It follows Partner and group activity, skips blocked people, and never names the goal. Once per goal: `announced` travels with a goal back to draft, so publishing again is quiet. If it went back to draft before the pushes went out, nobody was told, so publishing again sends them.
- **After publishing** (Jan 1, migration `20270101120000_group_goal_totals_and_why.sql`) the name and Why can change on every kind, the target amount on Repeats and Adds up (not a daily count), and the target end on One time and Adds up. The rest shows locked. Members' copies follow; connected goals keep their own. A new Repeats target starts next week or month; a new Adds up target applies right away. Changing only the Why sends no push.
- **The form** uses the same rows and components as a goal's Details (`PlanFields` with `published` for the locked rows).
- **Back to draft** is on Edit group goal, only for the admin who created the goal, until any member logs progress: a run on a copy, a run on a connected goal from the day it connected, or a one-time goal finished or its percent moved. Progress still counts after that member disconnects, deletes their copy or leaves. A run that is undone while the goal is still linked no longer counts.
- Going back deletes members' copies, unlinks connected goals (own names back) and leaves no Past goals entry. Publishing again makes a new group goal, so everyone gets a copy again, including anyone who had removed theirs.
- Group goals from before this are all published.
