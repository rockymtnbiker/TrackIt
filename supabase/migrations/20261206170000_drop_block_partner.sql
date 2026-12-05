-- Slice 12e: retire version 1's block_partner.
--
-- RUN AFTER THE APP UPDATE IS OUT (the 12e build no longer calls it). Older builds still on
-- phones call it from partner chat's Block; after this runs, that button fails with an error
-- instead of blocking. Blocking now goes through user_blocks.
--
-- If the drop says the function doesn't exist with these arguments, check its signature in
-- Database > Functions and change (uuid) to match.

drop function if exists public.block_partner(uuid);
