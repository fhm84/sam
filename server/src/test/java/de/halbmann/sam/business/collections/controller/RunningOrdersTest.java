package de.halbmann.sam.business.collections.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.collections.RunningOrderEntry;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import java.time.Duration;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class RunningOrdersTest {

    private static CollectionItem item(CollectionItemType type, Duration duration) {
        CollectionItem item = new CollectionItem();
        item.setType(type);
        item.setDuration(duration);
        return item;
    }

    private static CollectionItem piece(Duration duration) {
        return item(CollectionItemType.SHEET, duration);
    }

    private static CollectionItem text(Duration duration) {
        return item(CollectionItemType.TEXT, duration);
    }

    private static RunningOrder order(LocalTime start, CollectionItem... items) {
        return order(start, null, items);
    }

    private static RunningOrder order(LocalTime start, Duration changeover, CollectionItem... items) {
        SheetCollection collection = new SheetCollection();
        collection.setStartTime(start);
        collection.setChangeover(changeover);
        collection.setItems(List.of(items));
        return RunningOrders.of(collection);
    }

    private static List<LocalTime> starts(RunningOrder order) {
        return order.getEntries().stream().map(RunningOrderEntry::getStartsAt).toList();
    }

    private static List<Boolean> estimated(RunningOrder order) {
        return order.getEntries().stream().map(RunningOrderEntry::isEstimated).toList();
    }

    @Test
    void addsUpPiecesAndTexts() {
        RunningOrder order = order(
                LocalTime.of(19, 30),
                text(Duration.ofMinutes(5)),
                piece(Duration.ofSeconds(200)),
                piece(Duration.ofSeconds(100)),
                text(Duration.ofMinutes(20)),
                piece(Duration.ofMinutes(4)));

        // 19:38:20 counts on as such, only the display is cut to minutes
        assertEquals(
                List.of(
                        LocalTime.of(19, 30),
                        LocalTime.of(19, 35),
                        LocalTime.of(19, 38),
                        LocalTime.of(19, 40),
                        LocalTime.of(20, 0)),
                starts(order));
        assertEquals(LocalTime.of(20, 4), order.getEndsAt());
        assertEquals(Duration.ofMinutes(9), order.getMusic());
        assertEquals(Duration.ofMinutes(25), order.getTexts());
        assertEquals(0, order.getPiecesWithoutDuration());
    }

    @Test
    void timesAfterAPieceWithoutLengthAreEstimates_textsWithoutMinutesAreNot() {
        RunningOrder order = order(
                LocalTime.of(10, 0),
                text(null),
                piece(null),
                piece(Duration.ofMinutes(3)),
                piece(Duration.ZERO),
                text(null));

        assertEquals(List.of(false, false, true, true, true), estimated(order));
        assertEquals(2, order.getPiecesWithoutDuration());
        assertEquals(LocalTime.of(10, 3), order.getEndsAt());
    }

    @Test
    void changeoverCountsOnceBetweenTwoPieces_butNotAroundAnInterval() {
        RunningOrder order = order(
                LocalTime.of(20, 0),
                Duration.ofSeconds(90),
                text(null),
                piece(Duration.ofMinutes(4)),
                piece(Duration.ofMinutes(4)),
                text(null),
                text(null),
                piece(Duration.ofMinutes(3)),
                text(Duration.ofMinutes(20)),
                text(null),
                piece(Duration.ofMinutes(5)));

        assertEquals(
                List.of(
                        LocalTime.of(20, 0),
                        LocalTime.of(20, 0),
                        LocalTime.of(20, 5), // 20:05:30
                        LocalTime.of(20, 9), // the announcements come right after the piece
                        LocalTime.of(20, 9),
                        LocalTime.of(20, 11),
                        LocalTime.of(20, 14),
                        LocalTime.of(20, 34),
                        LocalTime.of(20, 34)),
                starts(order));
        assertEquals(Duration.ofMinutes(3), order.getChangeovers());
        assertEquals(LocalTime.of(20, 39), order.getEndsAt());
    }

    @Test
    void withoutAStartTime_onlyTheLengths() {
        RunningOrder order = order(null, piece(Duration.ofMinutes(3)), text(Duration.ofMinutes(10)));

        assertEquals(Arrays.asList(null, null), starts(order));
        assertNull(order.getEndsAt());
        assertEquals(Duration.ofMinutes(3), order.getMusic());
        assertEquals(Duration.ofMinutes(10), order.getTexts());
    }

    @Test
    void startsOverAtMidnight() {
        RunningOrder order = order(LocalTime.of(23, 50), piece(Duration.ofMinutes(15)), piece(Duration.ofMinutes(5)));

        assertEquals(List.of(LocalTime.of(23, 50), LocalTime.of(0, 5)), starts(order));
        assertEquals(LocalTime.of(0, 10), order.getEndsAt());
    }

    @Test
    void emptyCollection() {
        RunningOrder order = order(LocalTime.of(19, 30));

        assertEquals(List.of(), order.getEntries());
        assertEquals(LocalTime.of(19, 30), order.getEndsAt());
        assertEquals(Duration.ZERO, order.getMusic());
    }
}
