-- Access model (ADR-0021): favourites are personal bookmarks of each login. The shared favourite
-- flag becomes the "Repertoire" collection, which is not released: the librarian releases it like
-- any collection. With exactly one ensemble, the collection belongs to it.

CREATE TABLE user_favorites
(
    userId  varchar(255) NOT NULL,
    sheetId uuid         NOT NULL,
    created timestamp(6) NOT NULL,
    PRIMARY KEY (userId, sheetId),
    CONSTRAINT fk_user_favorites_sheet FOREIGN KEY (sheetId) REFERENCES sheets (id) ON DELETE CASCADE
);

-- Deleting a sheet looks up its favourites by sheet
CREATE INDEX ix_user_favorites_sheet ON user_favorites (sheetId);

-- The "Repertoire" collection with today's favourites, by title. Inserted here, not through
-- Hibernate, so it gets its audit rows here too: Envers' validity strategy closes the previous
-- audit row on the next change, and fails when there is none.
CREATE TEMPORARY TABLE repertoire_items ON COMMIT DROP AS
SELECT gen_random_uuid()                                                   AS item_id,
       s.id                                                                AS sheet_id,
       -- Not "new" in the collection: they were favourites before, at the latest since the sheet exists
       coalesce(s.created, now() AT TIME ZONE 'UTC')                       AS added,
       (row_number() OVER (ORDER BY lower(s.title), s.id) - 1)::int        AS position
FROM sheets s
WHERE s.favorite;

CREATE TEMPORARY TABLE repertoire ON COMMIT DROP AS
SELECT gen_random_uuid()                                                   AS collection_id,
       nextval('REVINFO_SEQ')::int                                         AS rev,
       (SELECT id FROM ensembles WHERE (SELECT count(*) FROM ensembles) = 1) AS ensemble_id
WHERE EXISTS (SELECT 1 FROM repertoire_items);

INSERT INTO REVINFO (REV, REVTSTMP, user_id)
SELECT rev, (extract(epoch FROM now()) * 1000)::bigint, NULL
FROM repertoire;

INSERT INTO sheet_collections (id, created, lastUpdate, version, name, type, visibility, ensembleId)
SELECT collection_id, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC', 0, 'Repertoire', 'FOLDER',
       'ADMINS_ONLY', ensemble_id
FROM repertoire;

INSERT INTO sheet_collections_aud (id, rev, revtype, name, type, visibility, ensembleId)
SELECT collection_id, rev, 0, 'Repertoire', 'FOLDER', 'ADMINS_ONLY', ensemble_id
FROM repertoire;

INSERT INTO collection_items (id, created, lastUpdate, version, sheet_id, item_type)
SELECT i.item_id, i.added, i.added, 0, i.sheet_id, 'SHEET'
FROM repertoire_items i, repertoire;

INSERT INTO collection_items_aud (id, rev, revtype, sheet_id, item_type)
SELECT i.item_id, r.rev, 0, i.sheet_id, 'SHEET'
FROM repertoire_items i, repertoire r;

INSERT INTO sheet_collections_items (sheet_collections_id, items_id, items_order)
SELECT r.collection_id, i.item_id, i.position
FROM repertoire_items i, repertoire r;

INSERT INTO sheet_collections_items_aud (rev, sheet_collections_id, items_id, items_order, revtype)
SELECT r.rev, r.collection_id, i.item_id, i.position, 0
FROM repertoire_items i, repertoire r;

-- The shared flag is gone; its history goes with it
ALTER TABLE sheets DROP COLUMN favorite;
ALTER TABLE sheets_aud DROP COLUMN favorite;
