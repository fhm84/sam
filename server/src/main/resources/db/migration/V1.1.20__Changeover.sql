-- Running order: the time between two pieces of a setlist (applause, getting the next sheets
-- ready) in nanoseconds, as sheets.duration.

ALTER TABLE sheet_collections ADD COLUMN changeover bigint;
ALTER TABLE sheet_collections_aud ADD COLUMN changeover bigint;
