package de.halbmann.sam.enrichment.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import de.halbmann.sam.api.entity.sheets.SheetEnrichment;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.enrichment.boundary.SheetEnricher;
import de.halbmann.sam.enrichment.entity.SheetEnrichmentResult;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class SheetEnrichmentServiceTest {

    static final String SHEET_ID = "5a2fca94-2dc6-4332-95e4-93f16f139441";

    @Mock
    SheetEnricher enricher;

    @Mock
    SheetService sheetService;

    @Spy
    MeterRegistry registry = new SimpleMeterRegistry();

    @InjectMocks
    SheetEnrichmentService service;

    @Test
    void asksForNotesInTheCallersLanguage() {
        when(sheetService.getSheet(SHEET_ID)).thenReturn(sheet(null));
        when(enricher.enrich(anyString(), eq("de")))
                .thenReturn(new SheetEnrichmentResult(
                        List.of("Festive", "polka"), null, null, "Eine schwungvolle Polka.", null));

        SheetEnrichment result = service.enrich(SHEET_ID, Locale.GERMAN);

        assertEquals("Eine schwungvolle Polka.", result.suggestedAdditionalNotes());
        assertEquals(Set.of("festive"), result.suggestedTags(), "lower case, existing tags dropped");
    }

    @Test
    void englishForEnglish() {
        when(sheetService.getSheet(SHEET_ID)).thenReturn(sheet(null));
        when(enricher.enrich(anyString(), eq("en")))
                .thenReturn(new SheetEnrichmentResult(List.of(), null, null, "A lively polka.", null));

        assertEquals("A lively polka.", service.enrich(SHEET_ID, Locale.ENGLISH).suggestedAdditionalNotes());
    }

    @Test
    void keepsExistingNotes() {
        when(sheetService.getSheet(SHEET_ID)).thenReturn(sheet("Rückseite: Am Bach"));
        when(enricher.enrich(anyString(), eq("de")))
                .thenReturn(new SheetEnrichmentResult(List.of(), null, null, "Eine schwungvolle Polka.", null));

        assertNull(service.enrich(SHEET_ID, Locale.GERMAN).suggestedAdditionalNotes());
    }

    private static SheetMusic sheet(String notes) {
        SheetMusic sheet = new SheetMusic();
        sheet.setTitle("Garten-Polka");
        sheet.setTags(Set.of("polka"));
        sheet.setAdditionalNotes(notes);
        return sheet;
    }
}
