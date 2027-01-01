-- Which of an instrument's parts a seat plays, best first: {2,3,1} is "the 2nd, else the 3rd, else
-- the 1st". Empty: no preference, the member gets all parts of the instrument.

ALTER TABLE ensemble_memberships ADD COLUMN preferredParts integer[] NOT NULL DEFAULT '{}';
ALTER TABLE ensemble_memberships_aud ADD COLUMN preferredParts integer[];
