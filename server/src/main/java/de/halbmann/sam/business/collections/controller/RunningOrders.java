package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.collections.RunningOrderEntry;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import java.time.Duration;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;

/** Works out the clock times of a collection's items, for its page and the programme PDF alike. */
final class RunningOrders {

    private RunningOrders() {}

    /**
     * The running order of a collection with all its items. A text without minutes takes no time; a
     * piece without a length doesn't either, but makes the times after it a guess. The changeover
     * counts once between two pieces, unless a text with minutes (an interval) lies between them:
     * the band changes its sheets during that.
     */
    static RunningOrder of(final SheetCollection collection) {
        RunningOrder order = new RunningOrder();
        order.setStartTime(collection.getStartTime());
        Duration music = Duration.ZERO;
        Duration texts = Duration.ZERO;
        Duration changeovers = Duration.ZERO;
        Duration changeover = collection.getChangeover() != null ? collection.getChangeover() : Duration.ZERO;
        boolean changeoverDue = false;
        int withoutDuration = 0;
        for (CollectionItem item : collection.getItems()) {
            if (changeoverDue && item.getType() == CollectionItemType.SHEET) {
                changeovers = changeovers.plus(changeover);
            }
            RunningOrderEntry entry = new RunningOrderEntry();
            entry.setItemId(item.getId());
            entry.setStartsAt(clock(collection.getStartTime(), music.plus(texts).plus(changeovers)));
            entry.setEstimated(withoutDuration > 0);
            order.getEntries().add(entry);

            Duration duration = item.getDuration() != null ? item.getDuration() : Duration.ZERO;
            if (item.getType() == CollectionItemType.TEXT) {
                texts = texts.plus(duration);
                changeoverDue = changeoverDue && duration.isZero();
            } else {
                music = music.plus(duration);
                changeoverDue = true;
                if (duration.isZero()) {
                    withoutDuration++;
                }
            }
        }
        order.setMusic(music);
        order.setTexts(texts);
        order.setChangeovers(changeovers);
        order.setPiecesWithoutDuration(withoutDuration);
        order.setEndsAt(clock(collection.getStartTime(), music.plus(texts).plus(changeovers)));
        return order;
    }

    private static LocalTime clock(final LocalTime start, final Duration elapsed) {
        return start != null ? start.plus(elapsed).truncatedTo(ChronoUnit.MINUTES) : null;
    }
}
