package de.halbmann.sam.business.collections.controller;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** The members' "neu" badge: pieces added to a collection within the last 14 days (UTC timestamps). */
class CollectionItemMapperRecentTest {

    private static LocalDateTime daysAgo(final int days) {
        return LocalDateTime.now(ZoneOffset.UTC).minusDays(days);
    }

    @Test
    void marksPiecesAddedWithinFourteenDays() {
        assertTrue(CollectionItemMapper.isRecent(daysAgo(1)));
        assertTrue(CollectionItemMapper.isRecent(daysAgo(13)));
        assertFalse(CollectionItemMapper.isRecent(daysAgo(15)));
        assertFalse(CollectionItemMapper.isRecent(null));
    }
}
