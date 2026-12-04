package de.halbmann.sam.business.collections.boundary;

import de.halbmann.sam.business.collections.entity.CollectionItemEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
public class CollectionItemRepository implements UuidRepository<CollectionItemEntity> {
    @Override
    public String entityName() {
        return "CollectionItem";
    }

    /** The item, if it belongs to this collection. */
    public Optional<CollectionItemEntity> findInCollection(UUID collectionId, UUID itemId) {
        return getEntityManager()
                .createQuery(
                        "SELECT cs FROM SheetCollectionEntity sc JOIN sc.items cs"
                                + " WHERE sc.id = :collectionId AND cs.id = :itemId",
                        CollectionItemEntity.class)
                .setParameter("collectionId", collectionId)
                .setParameter("itemId", itemId)
                .getResultStream()
                .findFirst();
    }

    /**
     * Moves an item to a position in its collection with native SQL, bypassing Envers (the audit
     * history doesn't record a reorder).
     */
    public void setPosition(final UUID collectionId, final UUID itemId, final int position) {
        getEntityManager()
                .createNativeQuery("UPDATE sheet_collections_items SET items_order = :ord"
                        + " WHERE sheet_collections_id = :collId AND items_id = :itemId")
                .setParameter("ord", position)
                .setParameter("collId", collectionId)
                .setParameter("itemId", itemId)
                .executeUpdate();
    }
}
