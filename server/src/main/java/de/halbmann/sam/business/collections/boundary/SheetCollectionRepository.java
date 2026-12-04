package de.halbmann.sam.business.collections.boundary;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.core.controller.LikePatterns;
import de.halbmann.sam.core.entity.PaginatedEntities;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@ApplicationScoped
public class SheetCollectionRepository implements PanacheRepositoryBase<SheetCollectionEntity, UUID> {

    public PaginatedEntities<SheetCollectionEntity> findCollections(
            final PaginationRequest paginationRequest,
            final String nameFilter,
            final CollectionType typeFilter,
            final CollectionReader reader) {
        Sort sort = Sort.ascending("name");
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();

        String visible = reader.condition("", params);
        if (visible != null) {
            conditions.add(visible);
        }
        if (nameFilter != null && !nameFilter.isEmpty()) {
            conditions.add("lower(name) like :name" + LikePatterns.ESCAPE_CLAUSE);
            params.put("name", LikePatterns.contains(nameFilter.toLowerCase(Locale.ROOT)));
        }
        if (typeFilter != null) {
            conditions.add("type = :type");
            params.put("type", typeFilter);
        }

        long totalItems;
        List<SheetCollectionEntity> entities;

        if (params.isEmpty()) {
            entities = findAll(sort)
                    .page(paginationRequest.getPage(), paginationRequest.getSize())
                    .list();
            totalItems = count();
        } else {
            String filter = String.join(" and ", conditions);
            entities = find(filter, sort, params)
                    .page(paginationRequest.getPage(), paginationRequest.getSize())
                    .list();
            totalItems = count(filter, params);
        }
        return new PaginatedEntities<>(entities, totalItems);
    }

    /** Collections containing the sheet, limited to what {@code reader} may see ({@code null}: all of them). */
    public PaginatedEntities<SheetCollectionEntity> findBySheetId(
            UUID sheetId, PaginationRequest pagination, CollectionReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("sheetId", sheetId);
        String visible = reader == null ? null : reader.condition("sc.", params);
        String where =
                " FROM SheetCollectionEntity sc JOIN sc.items cs WHERE TYPE(cs) = SheetCollectionItemEntity AND TREAT(cs AS SheetCollectionItemEntity).sheet.id = :sheetId"
                        + (visible == null ? "" : " AND " + visible);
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

    /** The collections released (visibility {@code WHOLE_ENSEMBLE}) to this ensemble. */
    public List<SheetCollectionEntity> findReleasedTo(final UUID ensembleId) {
        return list("ensembleId = ?1 and visibility = ?2", ensembleId, CollectionVisibility.WHOLE_ENSEMBLE);
    }

    /**
     * The collections released (visibility {@code WHOLE_ENSEMBLE}) to these ensembles whose
     * visibility window, if set, holds {@code today}: what their members see now.
     */
    public List<SheetCollectionEntity> findReleasedToWithin(final Set<UUID> ensembleIds, final LocalDate today) {
        if (ensembleIds.isEmpty()) {
            return List.of();
        }
        return list(
                "ensembleId in :ensembles and visibility = :released"
                        + " and (visibleFrom is null or visibleFrom <= :today)"
                        + " and (visibleUntil is null or visibleUntil >= :today)",
                Map.of("ensembles", ensembleIds, "released", CollectionVisibility.WHOLE_ENSEMBLE, "today", today));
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
