-- Access model (ADR-0021): a seat can end on a date (e.g. a substitute's), after which it no
-- longer counts; a member can read the whole archive instead of only what is released to their
-- ensembles. Existing seats stay open-ended, and nobody gets the whole archive until the
-- librarian grants it.

ALTER TABLE ensemble_memberships ADD COLUMN activeUntil date;
ALTER TABLE ensemble_memberships_aud ADD COLUMN activeUntil date;

ALTER TABLE members ADD COLUMN fullArchiveAccess boolean NOT NULL DEFAULT false;
ALTER TABLE members_aud ADD COLUMN fullArchiveAccess boolean;
