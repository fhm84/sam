-- Access model (ADR-0021): an optional window in which a released collection is visible to the
-- ensemble's members, e.g. a setlist from four weeks before the concert until shortly after.
-- Both days count; without one, the release alone decides.

ALTER TABLE sheet_collections ADD COLUMN visibleFrom date;
ALTER TABLE sheet_collections ADD COLUMN visibleUntil date;
ALTER TABLE sheet_collections_aud ADD COLUMN visibleFrom date;
ALTER TABLE sheet_collections_aud ADD COLUMN visibleUntil date;
