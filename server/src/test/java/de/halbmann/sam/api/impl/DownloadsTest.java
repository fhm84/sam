package de.halbmann.sam.api.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.business.sheets.controller.ExportResult;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

class DownloadsTest {

    @Test
    void disposition_encodesUmlautsAndSpacesAsUtf8() {
        assertEquals(
                "attachment; filename*=utf-8''Fr%C3%BChling%20%E2%80%93%20Klarinette.pdf",
                Downloads.disposition("attachment", "Frühling – Klarinette.pdf"));
        assertEquals("inline; filename*=utf-8''a%2Bb.pdf", Downloads.disposition("inline", "a+b.pdf"));
    }

    @Test
    void exports_areSavedAndNeverCached() {
        try (Response response =
                Downloads.attachment(new ExportResult(out -> {}, "Liste.csv", "text/csv; charset=UTF-8"))) {
            assertEquals(200, response.getStatus());
            assertEquals("attachment; filename*=utf-8''Liste.csv", response.getHeaderString("Content-Disposition"));
            assertEquals("no-store", response.getHeaderString("Cache-Control"));
        }
    }
}
