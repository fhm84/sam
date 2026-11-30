-- Access model (ADR-0021): each ensemble can name its collection for trying out new pieces
-- ("Zum Anspielen"); sheets are added to it with one click. Deleting the collection clears it.

ALTER TABLE ensembles ADD COLUMN trialCollectionId uuid;
ALTER TABLE ensembles_aud ADD COLUMN trialCollectionId uuid;

ALTER TABLE ensembles
    ADD CONSTRAINT fk_ensembles_trial_collection
        FOREIGN KEY (trialCollectionId) REFERENCES sheet_collections (id) ON DELETE SET NULL;
