package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.MyCollection;
import de.halbmann.sam.api.entity.collections.NextConcert;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.business.collections.boundary.CollectionReader;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.security.AccessContext;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The collections released to the caller's ensembles, for their home page (access model task 17):
 * released ({@code WHOLE_ENSEMBLE}) collections of the ensembles of their active seats, inside
 * their visibility window, whether or not released-only reading is on.
 */
@ApplicationScoped
@Transactional
public class MyCollectionsService {

    @Inject
    AccessContext access;

    @Inject
    SheetCollectionRepository repository;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    SheetCollectionMapper mapper;

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    /** Upcoming dates first (soonest first), then the rest by name. */
    public List<MyCollection> list() {
        LocalDate today = access.today();
        Map<UUID, EnsembleEntity> ensembles = ensembleRepository.findByIds(access.ensembleIds()).stream()
                .collect(Collectors.toMap(EnsembleEntity::getId, Function.identity()));
        return repository.findReleasedToWithin(ensembles.keySet(), today).stream()
                .sorted(upcomingFirst(today))
                .map(collection -> toDto(collection, ensembles.get(collection.getEnsembleId())))
                .toList();
    }

    /** The soonest concert of the caller's ensembles; for those who write everything, else of any. */
    public Optional<NextConcert> nextConcert() {
        // As with released-only reading on, and for conductors and full archive access too: a concert
        // outside its visibility window isn't a member's next one, even where they could open it
        CollectionReader reader = new CollectionReader(
                access.isAdmin(),
                access.isLibrarian(),
                access.userId(),
                true,
                false,
                access.ensembleIds(),
                access.conductorOf(),
                access.today());
        return repository
                .findNextConcert(reader, true)
                .or(() -> access.writesEverything() ? repository.findNextConcert(reader, false) : Optional.empty())
                .map(this::toNextConcert);
    }

    private NextConcert toNextConcert(final SheetCollectionEntity collection) {
        List<UUID> sheetIds =
                pieces(collection).map(piece -> piece.getSheet().getId()).toList();
        UUID ensembleId = collection.getEnsembleId();
        RunningOrder order = RunningOrders.of(mapper.toDto(collection));
        NextConcert dto = new NextConcert();
        dto.setCollection(mapper.toDtoWithoutItems(collection));
        dto.setPieceCount(sheetIds.size());
        dto.setDuration(order.getMusic().plus(order.getTexts()).plus(order.getChangeovers()));
        dto.setEndsAt(order.getEndsAt());
        dto.setPiecesWithoutDuration(order.getPiecesWithoutDuration());
        if (ensembleId != null) {
            dto.setEnsembleName(ensembleRepository
                    .findByIdOptional(ensembleId)
                    .map(EnsembleEntity::getName)
                    .orElse(null));
            if (access.managesEnsemble(ensembleId)) {
                dto.setIncompletePieces(
                        incompletePieces(sheetIds, coverageSnapshotService.findSummaries(ensembleId, sheetIds)));
            }
        }
        return dto;
    }

    /**
     * {@code null} unless the coverage of every piece is known: the ensemble may have no voices yet,
     * or a piece may not have been evaluated.
     */
    static Integer incompletePieces(final List<UUID> sheetIds, final Map<UUID, CoverageSnapshotSummary> coverage) {
        if (sheetIds.isEmpty() || !coverage.keySet().containsAll(sheetIds)) {
            return null;
        }
        return (int) sheetIds.stream()
                .map(coverage::get)
                .filter(summary -> summary.getStatus() == CoverageStatus.INCOMPLETE)
                .count();
    }

    private static Stream<SheetCollectionItemEntity> pieces(final SheetCollectionEntity collection) {
        return collection.getItems().stream()
                .filter(SheetCollectionItemEntity.class::isInstance)
                .map(SheetCollectionItemEntity.class::cast);
    }

    private static Comparator<SheetCollectionEntity> upcomingFirst(final LocalDate today) {
        Function<SheetCollectionEntity, Boolean> upcoming = collection ->
                collection.getDate() != null && !collection.getDate().isBefore(today);
        return Comparator.comparing((SheetCollectionEntity collection) -> !upcoming.apply(collection))
                .thenComparing(collection -> upcoming.apply(collection) ? collection.getDate() : LocalDate.MIN)
                .thenComparing(SheetCollectionEntity::getName, String.CASE_INSENSITIVE_ORDER);
    }

    private MyCollection toDto(final SheetCollectionEntity collection, final EnsembleEntity ensemble) {
        List<SheetCollectionItemEntity> pieces = pieces(collection).toList();
        MyCollection dto = new MyCollection();
        // The home page needs no items: the counts below say enough
        dto.setCollection(mapper.toDtoWithoutItems(collection));
        dto.setEnsembleName(ensemble == null ? null : ensemble.getName());
        dto.setTrial(ensemble != null && Objects.equals(ensemble.getTrialCollectionId(), collection.getId()));
        dto.setPieceCount(pieces.size());
        dto.setNewPieceCount((int) pieces.stream()
                .filter(piece -> CollectionItemMapper.isRecent(piece.getCreated()))
                .count());
        return dto;
    }
}
