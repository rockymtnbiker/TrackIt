-- Slice 12b-2: partner messages are sent only through the send-partner-message Edge Function.
--
-- RUN THIS ONLY AFTER send-partner-message is deployed AND tested on a phone (a normal message
-- sends, a filtered word and a teen's email address are refused). Until then the direct insert
-- policy is harmless: the new app no longer uses it, and older builds still on phones need it.
-- Once this runs, older app builds can't send partner messages until they update.
--
-- The function inserts with the service role, which RLS doesn't apply to, so it keeps working.
-- Reading, deleting your own messages and connection_reads are unchanged.

drop policy if exists messages_insert on public.messages;
