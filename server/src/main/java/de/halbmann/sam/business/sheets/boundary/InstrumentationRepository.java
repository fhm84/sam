package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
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

    /** The sheet's instrumentations, by instrument name and part label. */
    public List<InstrumentationEntity> findBySheet(final UUID sheetId) {
        return find("sheet.id = ?1", Sort.ascending("instrument.name", "partLabel"), sheetId)
                .list();
    }

    /** The instrumentation this attachment is linked to, if any. */
    public Optional<InstrumentationEntity> findByAttachment(final UUID attachmentId) {
        return find("select i from InstrumentationEntity i join i.attachments a where a.id = ?1", attachmentId)
                .firstResultOptional();
    }

    /** How many parts use the instrument. */
    public long countByInstrument(final String instrumentId) {
        return count("instrument.id = ?1", instrumentId);
    }
}
