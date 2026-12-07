package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetMusicSearchResult;
import de.halbmann.sam.business.collections.boundary.CollectionReader;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.PartCountFilter;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Which sheets a caller may read (ADR-0021): the whole archive, or the sheets in a collection
 * released to one of their ensembles ({@code WHOLE_ENSEMBLE} visibility, the collection's ensemble
 * among {@code ensembleIds}) whose visibility window, if it has one, includes {@code today}.
 *
 * <p>Of a readable sheet, members read every part. Substitutes and guests ({@code SUBSTITUTE} /
 * {@code GUEST} seats only) read {@code partInstruments}' parts, without a full score filed under
 * them, and of the sheet's own documents only the {@link #SUBSTITUTE_SHEET_DOCUMENTS}: a full
 * score, a combined part PDF or an untyped upload would show every other part.
 *
 * @param ensembleIds the ensembles of the caller's active seats; ignored for the whole archive
 * @param today the day the visibility windows are checked against; ignored for the whole archive
 * @param partInstruments the instruments whose parts the caller reads; {@code null} for every part
 */
public record SheetReader(boolean wholeArchive, Set<UUID> ensembleIds, LocalDate today, Set<String> partInstruments) {

    public static final SheetReader WHOLE_ARCHIVE = new SheetReader(true, Set.of(), null, null);

    /**
     * The sheet documents substitutes and guests read (an allow-list, decided 2026-12-03): none
     * that could hold other instruments' parts.
     */
    public static final Set<AttachmentType> SUBSTITUTE_SHEET_DOCUMENTS = EnumSet.of(
            AttachmentType.AUDIO,
            AttachmentType.LYRICS,
            AttachmentType.COVER,
            AttachmentType.PROGRAM_NOTE,
            AttachmentType.ANNOTATIONS,
            AttachmentType.EXTERNAL_LINK);

    public SheetReader {
        ensembleIds = Set.copyOf(ensembleIds);
        partInstruments = partInstruments == null ? null : Set.copyOf(partInstruments);
    }

    /** Released music only, for the given ensembles, as of {@code today}: every part of it. */
    public static SheetReader releasedTo(final Set<UUID> ensembleIds, final LocalDate today) {
        return new SheetReader(false, ensembleIds, today, null);
    }

    /** Released music only, and of it only the parts for {@code partInstruments} (substitutes, guests). */
    public static SheetReader releasedTo(
            final Set<UUID> ensembleIds, final LocalDate today, final Set<String> partInstruments) {
        return new SheetReader(false, ensembleIds, today, partInstruments);
    }

    /** Whether the caller reads every part of a readable sheet. */
    public boolean readsAllParts() {
        return partInstruments == null;
    }

    /** Whether the caller reads parts for this instrument (of a sheet they may read). */
    public boolean readsPartFor(final String instrumentId) {
        return partInstruments == null || (instrumentId != null && partInstruments.contains(instrumentId));
    }

    /**
     * Of these instruments (e.g. every seat the member ever had), the ones whose parts the caller
     * reads: all of them, or for substitutes and guests those of their active seats.
     */
    public Set<String> readablePartInstruments(final Collection<String> instrumentIds) {
        return instrumentIds.stream().filter(this::readsPartFor).collect(Collectors.toUnmodifiableSet());
    }

    public boolean readsPart(final InstrumentationEntity part) {
        return readsPartFor(part.instrumentId());
    }

    /**
     * Whether the caller reads a document of this type of a sheet they may read: attached to the
     * sheet itself ({@code part} {@code null}) or to one of its parts. The one place of the rule for
     * substitutes and guests (ADR-0021).
     */
    public boolean readsDocument(final InstrumentationEntity part, final AttachmentType type) {
        return part == null ? readsSheetDocument(type) : readsPart(part) && readsPartDocument(type);
    }

    /** Whether the caller reads a document of this type attached to the sheet itself, not to a part. */
    public boolean readsSheetDocument(final AttachmentType type) {
        return partInstruments == null || SUBSTITUTE_SHEET_DOCUMENTS.contains(type);
    }

    /** Whether the caller reads a document of this type attached to one of the parts they read. */
    public boolean readsPartDocument(final AttachmentType type) {
        return partInstruments == null || limitedToPartsReadsPartDocument(type);
    }

    /**
     * Of the documents filed under a part, the ones someone who reads only some instruments' parts
     * reads: not a full score, which shows every other part. Substitutes and guests, and share
     * links limited to instruments.
     */
    public static boolean limitedToPartsReadsPartDocument(final AttachmentType type) {
        return type != AttachmentType.FULL_SCORE;
    }

    /** Leaves out of the sheet the parts and documents the caller doesn't read. */
    public void limit(final SheetMusic sheet) {
        if (readsAllParts()) {
            return;
        }
        if (sheet.getInstrumentations() != null) {
            sheet.getInstrumentations().removeIf(part -> !readsPartFor(instrumentId(part)));
            sheet.getInstrumentations().forEach(this::limit);
        }
        if (sheet.getAttachments() != null) {
            sheet.getAttachments().removeIf(document -> !readsSheetDocument(document.getType()));
        }
        if (sheet instanceof SheetMusicSearchResult result && result.getCoverage() != null) {
            result.getCoverage().setDetails(List.of());
        }
    }

    /** Leaves out of a part the caller reads the documents they don't read (a full score filed under it). */
    public Instrumentation limit(final Instrumentation part) {
        if (!readsAllParts() && part.getAttachments() != null) {
            part.getAttachments().removeIf(document -> !readsPartDocument(document.getType()));
        }
        return part;
    }

    /**
     * Leaves out the per-voice details, which name the instruments a sheet has parts for, for
     * readers who don't read every part. Score and status stay.
     */
    public void limit(final CoverageResult coverage) {
        if (!readsAllParts() && coverage != null) {
            coverage.setDetails(List.of());
        }
    }

    /**
     * The part count filters as this reader sees the sheet: one on an instrument whose parts they
     * don't read counts 0 parts. Such a filter that 0 parts meet drops out; empty when one that 0
     * parts don't meet leaves no sheet at all.
     */
    public Optional<List<PartCountFilter>> limit(final List<PartCountFilter> filters) {
        if (readsAllParts()) {
            return Optional.of(filters);
        }
        List<PartCountFilter> kept = new ArrayList<>();
        for (PartCountFilter filter : filters) {
            if (readsPartFor(filter.instrumentId())) {
                kept.add(filter);
            } else if (!filter.holdsFor(0)) {
                return Optional.empty();
            }
        }
        return Optional.of(kept);
    }

    private static String instrumentId(final Instrumentation part) {
        return part.getInstrument() != null ? part.getInstrument().getId() : null;
    }

    /**
     * JPQL condition limiting a query to the sheets this reader may read, or {@code null} when they
     * read all. {@code path} prefixes the sheet's fields ({@code "s."}, or {@code ""} in Panache
     * queries); the parameters it uses are added to {@code params}.
     */
    public String condition(final String path, final Map<String, Object> params) {
        if (wholeArchive) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        return path + "id in (select treat(released as SheetCollectionItemEntity).sheet.id"
                + " from SheetCollectionEntity releasing join releasing.items released"
                + " where type(released) = SheetCollectionItemEntity"
                + " and " + CollectionReader.releasedWithin("releasing.", ensembleIds, today, params, "released") + ")";
    }

    /**
     * The same rule as {@link #condition} in native SQL, for the full-text search and other native
     * queries: a condition on {@code sheetIdColumn} (e.g. {@code "s.id"}), or {@code null} when the
     * reader reads all. {@code SheetReaderTest} checks that both forms return the same sheets.
     */
    public String sqlCondition(final String sheetIdColumn, final Map<String, Object> params) {
        if (wholeArchive) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        params.put("releasedVisibilityName", CollectionVisibility.WHOLE_ENSEMBLE.name());
        params.put("releasedTo", ensembleIds);
        params.put("releaseDay", today);
        return sheetIdColumn + " in (select released.sheet_id from sheet_collections releasing"
                + " join sheet_collections_items position on position.sheet_collections_id = releasing.id"
                + " join collection_items released on released.id = position.items_id"
                + " where released.item_type = 'SHEET'"
                + " and releasing.visibility = :releasedVisibilityName"
                + " and releasing.ensembleId in (:releasedTo)"
                + " and (releasing.visibleFrom is null or releasing.visibleFrom <= :releaseDay)"
                + " and (releasing.visibleUntil is null or releasing.visibleUntil >= :releaseDay))";
    }
}
