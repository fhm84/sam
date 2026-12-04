package de.halbmann.sam.business.documents.boundary;

import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Optional;

@ApplicationScoped
public class DocumentRepository implements UuidRepository<DocumentEntity> {
    @Override
    public String entityName() {
        return "Document";
    }

    public Optional<DocumentEntity> findBySha256(String sha256) {
        return find("sha256", sha256).firstResultOptional();
    }

    public void incrementRefCount(DocumentEntity document) {
        document.setRefCount(document.getRefCount() + 1);
        persist(document); // Panache automatically handles merge if needed
    }

    public void decrementRefCount(DocumentEntity document) {
        document.setRefCount(document.getRefCount() - 1);
    }

    public PaginatedEntities<DocumentEntity> findUnlinked(int page, int size) {
        // Oldest upload first, id as the tiebreaker: without an order, pages could repeat or skip documents
        return new PaginatedEntities<>(
                find("refCount = 0", Sort.ascending("created", "id"))
                        .page(page, size)
                        .list(),
                count("refCount = 0"));
    }
}
