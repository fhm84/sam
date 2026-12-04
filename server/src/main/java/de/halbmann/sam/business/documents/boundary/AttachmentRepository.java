package de.halbmann.sam.business.documents.boundary;

import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import jakarta.enterprise.context.ApplicationScoped;

@ApplicationScoped
public class AttachmentRepository implements UuidRepository<AttachmentEntity> {
    @Override
    public String entityName() {
        return "Attachment";
    }
}
