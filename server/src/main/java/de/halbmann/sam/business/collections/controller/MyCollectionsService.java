package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.MyCollection;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.security.AccessContext;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The collections released to the caller's ensembles, for their home page (access model task 17):
 * released ({@code WHOLE_ENSEMBLE}) collections of the ensembles of their active seats, inside
 * their visibility window, whether or not released-only reading is on.
 */
@ApplicationScoped
@Transactional
public class MyCollectionsService {

    /** Pieces added within this time are new to the members, as the collection view's badge. */
    static final Duration NEW_PIECE_AGE = Duration.ofDays(14);

    @Inject
    AccessContext access;

    @Inject
    SheetCollectionRepository repository;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    SheetCollectionMapper mapper;

    /** Upcoming dates first (soonest first), then the rest by name. */
    public List<MyCollection> list() {
        LocalDate today = LocalDate.now();
        Map<UUID, EnsembleEntity> ensembles = access.ensembleIds().stream()
                .map(ensembleRepository::findByIdOptional)
                .flatMap(Optional::stream)
                .collect(Collectors.toMap(EnsembleEntity::getId, Function.identity()));
        LocalDateTime newSince = LocalDateTime.now(ZoneOffset.UTC).minus(NEW_PIECE_AGE);
        return repository.findReleasedToWithin(ensembles.keySet(), today).stream()
                .sorted(upcomingFirst(today))
                .map(collection -> toDto(collection, ensembles.get(collection.getEnsembleId()), newSince))
                .toList();
    }

    private static Comparator<SheetCollectionEntity> upcomingFirst(final LocalDate today) {
        Function<SheetCollectionEntity, Boolean> upcoming = collection ->
                collection.getDate() != null && !collection.getDate().isBefore(today);
        return Comparator.comparing((SheetCollectionEntity collection) -> !upcoming.apply(collection))
                .thenComparing(collection -> upcoming.apply(collection) ? collection.getDate() : LocalDate.MIN)
                .thenComparing(SheetCollectionEntity::getName, String.CASE_INSENSITIVE_ORDER);
    }

    private MyCollection toDto(
            final SheetCollectionEntity collection, final EnsembleEntity ensemble, final LocalDateTime newSince) {
        List<SheetCollectionItemEntity> pieces = collection.getItems().stream()
                .filter(SheetCollectionItemEntity.class::isInstance)
                .map(SheetCollectionItemEntity.class::cast)
                .toList();
        MyCollection dto = new MyCollection();
        dto.setCollection(mapper.toDto(collection));
        dto.setEnsembleName(ensemble == null ? null : ensemble.getName());
        dto.setTrial(ensemble != null && Objects.equals(ensemble.getTrialCollectionId(), collection.getId()));
        dto.setPieceCount(pieces.size());
        dto.setNewPieceCount((int) pieces.stream()
                .filter(piece ->
                        piece.getCreated() != null && piece.getCreated().isAfter(newSince))
                .count());
        return dto;
    }
}
