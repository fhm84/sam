-- Collections put aside by hand (past concerts, old folders): left out of lists unless asked for.

ALTER TABLE sheet_collections ADD COLUMN archived boolean NOT NULL DEFAULT false;
ALTER TABLE sheet_collections_aud ADD COLUMN archived boolean;
