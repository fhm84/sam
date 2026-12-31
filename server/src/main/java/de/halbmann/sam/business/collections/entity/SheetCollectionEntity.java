package de.halbmann.sam.business.collections.entity;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.business.shared.entity.AbstractEntity;
import jakarta.persistence.*;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.envers.Audited;

/**
 * Groups multiple pieces of sheet music.
 */
@Getter
@Setter
@Entity
@Audited
@Table(name = "sheet_collections")
public class SheetCollectionEntity extends AbstractEntity {

    String name;

    String description;

    @Enumerated(EnumType.STRING)
    CollectionType type;

    LocalDate date;

    /** Where the performance takes place, as the band calls it. */
    String venue;

    /** When the performance starts; the running order counts from it. */
    LocalTime startTime;

    /** The time between two pieces (applause, changing sheets); {@code null} for none. */
    Duration changeover;

    /** Not released until the librarian releases it to the ensemble (ADR-0021). */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    CollectionVisibility visibility = CollectionVisibility.ADMINS_ONLY;

    String coverColor;

    UUID coverImageId;

    /**
     * Which ensemble this setlist/collection belongs to. Used to evaluate coverage against
     * the correct ensemble (e.g. for the AI setlist assistant); {@code null} for collections
     * not tied to a specific ensemble.
     */
    UUID ensembleId;

    /** First day a released collection is visible to the ensemble's members; {@code null}: from the release. */
    LocalDate visibleFrom;

    /** Last day (inclusive) it is visible to them; {@code null}: until the release is withdrawn. */
    LocalDate visibleUntil;

    /** Put aside: left out of lists unless asked for. Doesn't change who may see it. */
    @Column(nullable = false)
    boolean archived;

    /**
     * OIDC subject of the login that created the collection, so a {@code PRIVATE} collection can
     * be its creator's draft. {@code null} for collections created before it was recorded.
     */
    String createdBy;

    @OneToMany
    @JoinTable(
            name = "sheet_collections_items",
            joinColumns = @JoinColumn(name = "sheet_collections_id"),
            inverseJoinColumns = @JoinColumn(name = "items_id"))
    @OrderColumn(name = "items_order")
    List<CollectionItemEntity> items = new ArrayList<>();
}
