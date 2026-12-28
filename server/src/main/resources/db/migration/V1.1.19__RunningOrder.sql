-- Running order: when a setlist starts, and how long a text item (a speech, an interval) takes in
-- nanoseconds, as sheets.duration. The clock times are computed, not stored.

ALTER TABLE sheet_collections ADD COLUMN startTime time;
ALTER TABLE sheet_collections_aud ADD COLUMN startTime time;

ALTER TABLE collection_items ADD COLUMN duration bigint;
ALTER TABLE collection_items_aud ADD COLUMN duration bigint;
