package de.halbmann.sam.business.collections.boundary;

import static de.halbmann.sam.business.shared.boundary.QueryConditions.and;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.Performance;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.boundary.LikePatterns;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@ApplicationScoped
public class SheetCollectionRepository implements UuidRepository<SheetCollectionEntity> {
    @Override
    public String entityName() {
        return "SheetCollection";
    }

    public PaginatedEntities<SheetCollectionEntity> findCollections(
            final PaginationRequest paginationRequest,
            final String nameFilter,
            final CollectionType typeFilter,
            final boolean writableOnly,
            final boolean archived,
            final CollectionReader reader) {
        Sort sort = Sort.ascending("name", "id");
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();

        conditions.add("archived = :archived");
        params.put("archived", archived);
        String visible = reader.condition("", params);
        if (visible != null) {
            conditions.add(visible);
        }
        String writable = writableOnly ? reader.writableCondition("", params) : null;
        if (writable != null) {
            conditions.add(writable);
        }
        if (nameFilter != null && !nameFilter.isEmpty()) {
            conditions.add("lower(name) like :name" + LikePatterns.ESCAPE_CLAUSE);
            params.put("name", LikePatterns.contains(nameFilter.toLowerCase(Locale.ROOT)));
        }
        if (typeFilter != null) {
            conditions.add("type = :type");
            params.put("type", typeFilter);
        }

        return Paging.page(find(String.join(" and ", conditions), sort, params), paginationRequest);
    }

    /** Collections containing the sheet, limited to what {@code reader} may see ({@code null}: all of them). */
    public PaginatedEntities<SheetCollectionEntity> findBySheetId(
            UUID sheetId, PaginationRequest pagination, CollectionReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("sheetId", sheetId);
        String visible = reader == null ? null : reader.condition("sc.", params);
        String where =
                " FROM SheetCollectionEntity sc JOIN sc.items cs WHERE TYPE(cs) = SheetCollectionItemEntity AND TREAT(cs AS SheetCollectionItemEntity).sheet.id = :sheetId"
                        + and(visible);
        var countQuery = getEntityManager().createQuery("SELECT COUNT(DISTINCT sc)" + where, Long.class);
        var pageQuery = getEntityManager()
                .createQuery("SELECT DISTINCT sc" + where + " ORDER BY sc.name ASC", SheetCollectionEntity.class);
        params.forEach((name, value) -> {
            countQuery.setParameter(name, value);
            pageQuery.setParameter(name, value);
        });
        List<SheetCollectionEntity> page = pageQuery
                .setFirstResult(pagination.getPage() * pagination.getSize())
                .setMaxResults(pagination.getSize())
                .getResultList();
        return new PaginatedEntities<>(page, countQuery.getSingleResult());
    }

    /** The collections holding any of these sheets, whoever may see them (for deleting sheets). */
    public List<SheetCollectionEntity> findContainingSheets(final Set<UUID> sheetIds) {
        if (sheetIds.isEmpty()) {
            return List.of();
        }
        return getEntityManager()
                .createQuery(
                        "SELECT DISTINCT sc FROM SheetCollectionEntity sc JOIN sc.items cs WHERE TYPE(cs) = SheetCollectionItemEntity AND TREAT(cs AS SheetCollectionItemEntity).sheet.id IN :ids",
                        SheetCollectionEntity.class)
                .setParameter("ids", sheetIds)
                .getResultList();
    }

    /** The collections with a text item carrying this attachment (none for sheet attachments). */
    public List<SheetCollectionEntity> findByTextItemAttachment(UUID attachmentId) {
        return getEntityManager()
                .createQuery(
                        "SELECT DISTINCT sc FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " WHERE TYPE(cs) = TextCollectionItemEntity"
                                + " AND TREAT(cs AS TextCollectionItemEntity).attachment.id = :attachmentId",
                        SheetCollectionEntity.class)
                .setParameter("attachmentId", attachmentId)
                .getResultList();
    }

    /** The collections with a text item this document is linked to, by name. */
    public List<SheetCollectionEntity> findByTextItemDocument(final UUID documentId) {
        return getEntityManager()
                .createQuery(
                        "SELECT DISTINCT sc FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " WHERE TYPE(cs) = TextCollectionItemEntity"
                                + " AND TREAT(cs AS TextCollectionItemEntity).attachment.document.id = :documentId"
                                + " ORDER BY sc.name, sc.id",
                        SheetCollectionEntity.class)
                .setParameter("documentId", documentId)
                .getResultList();
    }

    /** The collections released (visibility {@code WHOLE_ENSEMBLE}) to this ensemble. */
    public List<SheetCollectionEntity> findReleasedTo(final UUID ensembleId) {
        return list("ensembleId = ?1 and visibility = ?2", ensembleId, CollectionVisibility.WHOLE_ENSEMBLE);
    }

    /**
     * The collections released (visibility {@code WHOLE_ENSEMBLE}) to these ensembles whose
     * visibility window, if set, holds {@code today}: what their members see now. Archived ones are
     * left out.
     */
    public List<SheetCollectionEntity> findReleasedToWithin(final Set<UUID> ensembleIds, final LocalDate today) {
        if (ensembleIds.isEmpty()) {
            return List.of();
        }
        Map<String, Object> params = new HashMap<>();
        return list(
                "archived = false and " + CollectionReader.releasedWithin("", ensembleIds, today, params, "released"),
                params);
    }

    /**
     * The soonest setlist from {@code reader}'s today on that they may see, drafts and archived ones
     * left out; with {@code ownOnly} only of the ensembles they have a seat in.
     */
    public Optional<SheetCollectionEntity> findNextConcert(final CollectionReader reader, final boolean ownOnly) {
        if (ownOnly && reader.ensembleIds().isEmpty()) {
            return Optional.empty();
        }
        Map<String, Object> params = new HashMap<>();
        params.put("setlist", CollectionType.SETLIST);
        params.put("draft", CollectionVisibility.PRIVATE);
        params.put("from", reader.today());
        String own = null;
        if (ownOnly) {
            own = "ensembleId in :own";
            params.put("own", reader.ensembleIds());
        }
        return find(
                        "type = :setlist and archived = false and visibility <> :draft and date >= :from" + and(own)
                                + and(reader.condition("", params))
                                + " order by date, startTime nulls last, name, id",
                        params)
                .firstResultOptional();
    }

    /** When and where the sheet was played, the latest first. */
    public List<Performance> findPerformances(final UUID sheetId, final Performances performances) {
        Map<String, Object> params = new HashMap<>();
        params.put("sheetId", sheetId);
        var query = getEntityManager()
                .createQuery(
                        "SELECT new " + Performance.class.getName()
                                + "(sc.id, sc.name, sc.date, sc.venue, e.name, COUNT(cs.id))"
                                + " FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " LEFT JOIN EnsembleEntity e ON e.id = sc.ensembleId"
                                + " WHERE TREAT(cs AS SheetCollectionItemEntity).sheet.id = :sheetId"
                                + and(performances.condition("sc.", params))
                                + " GROUP BY sc.id, sc.name, sc.date, sc.startTime, sc.venue, e.name"
                                + " ORDER BY sc.date DESC, sc.startTime DESC NULLS LAST, sc.name, sc.id",
                        Performance.class);
        params.forEach(query::setParameter);
        return query.getResultList();
    }

    /** The concerts from {@code from} to {@code to}, both included, that have pieces; the earliest first. */
    public List<SheetCollectionEntity> findConcerts(
            final LocalDate from, final LocalDate to, final Performances performances) {
        Map<String, Object> params = new HashMap<>();
        params.put("from", from);
        params.put("to", to);
        var query = getEntityManager()
                .createQuery(
                        "SELECT sc FROM SheetCollectionEntity sc WHERE sc.date BETWEEN :from AND :to"
                                + " AND EXISTS (SELECT 1 FROM sc.items cs WHERE TYPE(cs) = SheetCollectionItemEntity)"
                                + and(performances.condition("sc.", params))
                                + " ORDER BY sc.date, sc.startTime NULLS LAST, sc.name, sc.id",
                        SheetCollectionEntity.class);
        params.forEach(query::setParameter);
        return query.getResultList();
    }

    /** That a sheet was played on this day, in the setlist of this name. */
    public record SheetPerformance(UUID sheetId, LocalDate date, String setlist) {}

    /** When each of these sheets was played, the latest first. */
    public List<SheetPerformance> findPerformances(final Collection<UUID> sheetIds, final Performances performances) {
        if (sheetIds.isEmpty()) {
            return List.of();
        }
        Map<String, Object> params = new HashMap<>();
        params.put("sheetIds", sheetIds);
        var query = getEntityManager()
                .createQuery(
                        "SELECT new " + SheetPerformance.class.getName() + "(s.id, sc.date, sc.name)"
                                + " FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " JOIN TREAT(cs AS SheetCollectionItemEntity).sheet s"
                                + " WHERE s.id IN (:sheetIds)"
                                + and(performances.condition("sc.", params))
                                + " GROUP BY s.id, sc.id, sc.date, sc.name ORDER BY sc.date DESC, sc.name, sc.id",
                        SheetPerformance.class);
        params.forEach(query::setParameter);
        return query.getResultList();
    }

    /** When each of these sheets was last played; those without a performance are missing. */
    public Map<UUID, LocalDate> findLastPlayed(final Collection<UUID> sheetIds, final Performances performances) {
        if (sheetIds.isEmpty()) {
            return Map.of();
        }
        Map<String, Object> params = new HashMap<>();
        params.put("sheetIds", sheetIds);
        var query = getEntityManager()
                .createQuery(
                        "SELECT TREAT(cs AS SheetCollectionItemEntity).sheet.id, MAX(sc.date)"
                                + " FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " WHERE TREAT(cs AS SheetCollectionItemEntity).sheet.id IN (:sheetIds)"
                                + and(performances.condition("sc.", params))
                                + " GROUP BY TREAT(cs AS SheetCollectionItemEntity).sheet.id",
                        Object[].class);
        params.forEach(query::setParameter);
        return query.getResultStream().collect(Collectors.toMap(row -> (UUID) row[0], row -> (LocalDate) row[1]));
    }

    /** An instrument with parts in a collection and the number of its pieces it has parts in. */
    public record InstrumentPieces(InstrumentEntity instrument, long pieceCount) {}

    /** The instruments with parts in the collection's pieces, each with its number of pieces. */
    public List<InstrumentPieces> findInstrumentsWithParts(final UUID collectionId) {
        return getEntityManager()
                .createQuery(
                        "SELECT new " + InstrumentPieces.class.getName() + "(i.instrument, COUNT(DISTINCT s.id))"
                                + " FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " JOIN TREAT(cs AS SheetCollectionItemEntity).sheet s JOIN s.instrumentations i"
                                + " WHERE sc.id = :collectionId GROUP BY i.instrument",
                        InstrumentPieces.class)
                .setParameter("collectionId", collectionId)
                .getResultList();
    }
}
