-- Access model (ADR-0021): a collection's visibility is required, and a collection released to the
-- ensemble (WHOLE_ENSEMBLE) needs that ensemble, whose members are the ones who see it.

-- Unset meant "every login": keep that as released, as before
UPDATE sheet_collections SET visibility = 'WHOLE_ENSEMBLE' WHERE visibility IS NULL;

-- Released without an ensemble: with exactly one ensemble, it's that one ...
UPDATE sheet_collections
SET ensembleId = (SELECT id FROM ensembles)
WHERE visibility = 'WHOLE_ENSEMBLE'
  AND ensembleId IS NULL
  AND (SELECT count(*) FROM ensembles) = 1;

-- ... otherwise it is no longer released, and the librarian releases it to the right ensemble
UPDATE sheet_collections
SET visibility = 'ADMINS_ONLY'
WHERE visibility = 'WHOLE_ENSEMBLE'
  AND ensembleId IS NULL;

ALTER TABLE sheet_collections ALTER COLUMN visibility SET NOT NULL;
ALTER TABLE sheet_collections
    ADD CONSTRAINT ck_sheet_collections_release_has_ensemble
        CHECK (visibility <> 'WHOLE_ENSEMBLE' OR ensembleId IS NOT NULL);
