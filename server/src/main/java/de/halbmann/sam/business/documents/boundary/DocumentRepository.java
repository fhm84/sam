package de.halbmann.sam.business.documents.boundary;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.shared.boundary.LikePatterns;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@ApplicationScoped
public class DocumentRepository implements UuidRepository<DocumentEntity> {

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of("created", "filename", "size");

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

    /** What it takes to read a document's file. */
    public record StoredFile(UUID id, String filename, String path) {}

    /** Every document's file, the oldest first. */
    public List<StoredFile> findStoredFiles() {
        return getEntityManager()
                .createQuery(
                        "SELECT d.id, d.filename, d.path FROM DocumentEntity d ORDER BY d.created, d.id",
                        StoredFile.class)
                .getResultList();
    }

    /** How many documents have no link. */
    public long countUnlinked() {
        return count("refCount = 0");
    }

    /**
     * Documents without a link, the newest upload first unless {@code request} names a sort.
     *
     * @param filename part of the file name, case-insensitive; blank for all
     */
    public PaginatedEntities<DocumentEntity> findUnlinked(String filename, PaginationRequest request) {
        Sort sort = request.getSortBy() == null
                ? Sort.descending("created", "id")
                : Paging.sort(request, ALLOWED_SORT_FIELDS, "created");
        if (filename == null || filename.isBlank()) {
            return Paging.page(find("refCount = 0", sort), request);
        }
        return Paging.page(
                find(
                        "refCount = 0 and lower(filename) like lower(:filename)" + LikePatterns.ESCAPE_CLAUSE,
                        sort,
                        Map.of("filename", LikePatterns.contains(filename.trim()))),
                request);
    }
}
