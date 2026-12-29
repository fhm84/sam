-- Where a setlist's concert takes place, shown with its date (start page, programme).

ALTER TABLE sheet_collections ADD COLUMN venue varchar(255);
ALTER TABLE sheet_collections_aud ADD COLUMN venue varchar(255);
