package de.halbmann.sam.business.sheets.boundary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.business.sheets.entity.PartCountFilter;
import de.halbmann.sam.business.sheets.entity.PartCountFilter.Comparison;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** What a substitute's reader leaves out, without a database: documents, instruments, part counts. */
class SheetReaderLimitTest {

    private static final SheetReader SUBSTITUTE =
            SheetReader.releasedTo(Set.of(UUID.randomUUID()), LocalDate.now(), Set.of("TRUMPET"));
    private static final SheetReader MEMBER = SheetReader.releasedTo(Set.of(UUID.randomUUID()), LocalDate.now());

    @ParameterizedTest
    @EnumSource(AttachmentType.class)
    void substitute_readsOnlyTheAllowListedSheetDocuments(AttachmentType type) {
        assertEquals(SheetReader.SUBSTITUTE_SHEET_DOCUMENTS.contains(type), SUBSTITUTE.readsSheetDocument(type));
        assertTrue(MEMBER.readsSheetDocument(type));
    }

    @Test
    void substitute_readsNoFullScoreOnTheirPart() {
        assertFalse(SUBSTITUTE.readsPartDocument(AttachmentType.FULL_SCORE));
        assertTrue(SUBSTITUTE.readsPartDocument(AttachmentType.PART));
        assertTrue(MEMBER.readsPartDocument(AttachmentType.FULL_SCORE));
    }

    @Test
    void readablePartInstruments_keepsOnlyTheSubstitutesOwn() {
        assertEquals(Set.of("TRUMPET"), SUBSTITUTE.readablePartInstruments(List.of("TRUMPET", "TUBA")));
        assertEquals(Set.of("TRUMPET", "TUBA"), MEMBER.readablePartInstruments(List.of("TRUMPET", "TUBA")));
    }

    @Test
    void partCounts_onOtherInstruments_countZeroParts_forSubstitutes() {
        PartCountFilter ownTrumpet = new PartCountFilter("TRUMPET", Comparison.GTE, 1);
        PartCountFilter noTuba = new PartCountFilter("TUBA", Comparison.EQ, 0);
        PartCountFilter someTuba = new PartCountFilter("TUBA", Comparison.GTE, 1);

        assertEquals(Optional.of(List.of(ownTrumpet)), SUBSTITUTE.limit(List.of(ownTrumpet, noTuba)));
        assertEquals(Optional.empty(), SUBSTITUTE.limit(List.of(ownTrumpet, someTuba)));
        assertEquals(Optional.of(List.of(ownTrumpet, someTuba)), MEMBER.limit(List.of(ownTrumpet, someTuba)));
    }
}
