package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
public class InstrumentationRepository implements UuidRepository<InstrumentationEntity> {
    @Override
    public String entityName() {
        return "Instrumentation";
    }

    public void removeAttachment(AttachmentEntity attachment) {
        find(
                        "SELECT i FROM InstrumentationEntity i JOIN i.attachments a WHERE a.id = :id",
                        Map.of("id", attachment.getId()))
                .list()
                .forEach(i -> i.getAttachments().remove(attachment));
    }

    /** The sheet's instrumentations, in score order. */
    public List<InstrumentationEntity> findBySheet(final UUID sheetId) {
        return find("sheet.id = ?1", sheetId).stream()
                .sorted(InstrumentationEntity.ORDER)
                .toList();
    }

    /** How many parts of the archive have a physical location, and how many don't. */
    public record LocationCount(long known, long missing) {}

    public LocationCount countLocations() {
        long known = count("trim(physicalLocation) <> ''");
        return new LocationCount(known, count() - known);
    }

    /** A part and in how many sheets it occurs with this clef; the label is "" for a part without one. */
    public record PartCount(InstrumentEntity instrument, String partLabel, Clef clef, long sheets) {}

    /** How many sheets have parts, of this publisher or ({@code null}) in the whole archive. */
    public long countSheetsWithParts(final UUID exceptSheet, final String publisher) {
        return getEntityManager()
                .createQuery("SELECT COUNT(DISTINCT i.sheet.id) " + PARTS_OF_OTHER_SHEETS, Long.class)
                .setParameter("sheetId", exceptSheet)
                .setParameter("publisher", normalized(publisher))
                .getSingleResult();
    }

    /** The parts of those sheets, each with the number of sheets it occurs in. */
    public List<PartCount> countParts(final UUID exceptSheet, final String publisher) {
        return getEntityManager()
                .createQuery(
                        "SELECT i.instrument, COALESCE(i.partLabel, ''), i.clef, COUNT(DISTINCT i.sheet.id) "
                                + PARTS_OF_OTHER_SHEETS
                                + " GROUP BY i.instrument, COALESCE(i.partLabel, ''), i.clef",
                        PartCount.class)
                .setParameter("sheetId", exceptSheet)
                .setParameter("publisher", normalized(publisher))
                .getResultList();
    }

    private static final String PARTS_OF_OTHER_SHEETS = "FROM InstrumentationEntity i WHERE i.sheet.id <> :sheetId"
            + " AND (:publisher IS NULL OR LOWER(TRIM(i.sheet.publisher)) = :publisher)";

    private static String normalized(final String publisher) {
        return publisher == null ? null : publisher.trim().toLowerCase(Locale.ROOT);
    }

    /** The instrumentation this attachment is linked to, if any. */
    public Optional<InstrumentationEntity> findByAttachment(final UUID attachmentId) {
        return find("select i from InstrumentationEntity i join i.attachments a where a.id = ?1", attachmentId)
                .firstResultOptional();
    }

    /** The parts this document is linked to, by the title of their sheet. */
    public List<InstrumentationEntity> findByDocument(final UUID documentId) {
        return list(
                "from InstrumentationEntity i where exists (select 1 from i.attachments a where a.document.id = ?1)"
                        + " order by i.sheet.title, i.id",
                documentId);
    }

    /** How many parts use the instrument. */
    public long countByInstrument(final String instrumentId) {
        return count("instrument.id = ?1", instrumentId);
    }
}
