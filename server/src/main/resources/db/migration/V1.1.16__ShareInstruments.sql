-- Access model (ADR-0021, task 14): a collection share link limited to some instruments, e.g. a
-- setlist's trumpet parts for a substitute. A link without rows here covers every part.
CREATE TABLE share_instruments
(
    shareId      uuid NOT NULL,
    instrumentId varchar(255) NOT NULL,
    PRIMARY KEY (shareId, instrumentId),
    CONSTRAINT fk_share_instruments_share FOREIGN KEY (shareId) REFERENCES shares (id) ON DELETE CASCADE,
    -- No cascade: deleting the instrument would quietly widen the link to every part
    CONSTRAINT fk_share_instruments_instrument FOREIGN KEY (instrumentId) REFERENCES instruments (id)
);

CREATE INDEX ix_share_instruments_instrument ON share_instruments (instrumentId);
