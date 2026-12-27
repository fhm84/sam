package de.halbmann.sam.business.partsuggestions;

import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.sheets.PartSuggestions;
import de.halbmann.sam.api.entity.sheets.PartSuggestions.Basis;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleVoiceRepository;
import de.halbmann.sam.business.ensembles.entity.VoiceOptionEntity;
import de.halbmann.sam.business.instruments.controller.InstrumentMapper;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.instruments.entity.ScoreOrder;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository.PartCount;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Suggests parts to take over for a sheet, so nobody enters thirty parts by hand: the ones usual
 * among its publisher's sheets, another sheet's, or an ensemble's voices. It reads the whole archive,
 * so its endpoint is for the librarian and the admin.
 */
@ApplicationScoped
@Transactional
public class PartSuggestionService {

    /** From this many sheets with parts on, a publisher's own habits say more than the whole archive's. */
    static final int ENOUGH_SHEETS = 5;

    /** A part this many of the sheets have is taken over unless the user says otherwise ... */
    static final double USUAL_SHARE = 0.5;

    /** ... and one with at least this share is offered. */
    static final double OFFERED_SHARE = 0.2;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    EnsembleVoiceRepository ensembleVoiceRepository;

    @Inject
    InstrumentMapper instrumentMapper;

    /** A part under construction: the clef is the one most sheets have it in. */
    private record Part(InstrumentEntity instrument, String label, Clef clef, boolean usual) {
        static final Comparator<Part> ORDER =
                Comparator.comparing(Part::instrument, ScoreOrder.comparator()).thenComparing(Part::label);
    }

    private record PartKey(String instrumentId, String label) {}

    /** The parts usual among the sheets of the same publisher, else in the whole archive. */
    public PartSuggestions usual(final String sheetId) {
        final SheetMusicEntity sheet = sheetRepository.require(sheetId);
        final String publisher = sheet.getPublisher();
        if (publisher != null && !publisher.isBlank()) {
            final long sheets = instrumentationRepository.countSheetsWithParts(sheet.getId(), publisher);
            if (sheets >= ENOUGH_SHEETS) {
                return usual(Basis.PUBLISHER, sheet.getId(), publisher, sheets);
            }
        }
        final long sheets = instrumentationRepository.countSheetsWithParts(sheet.getId(), null);
        return usual(Basis.ARCHIVE, sheet.getId(), null, sheets);
    }

    private PartSuggestions usual(final Basis basis, final UUID sheetId, final String publisher, final long sheets) {
        final Map<PartKey, List<PartCount>> clefsByPart = new HashMap<>();
        for (final PartCount count : instrumentationRepository.countParts(sheetId, publisher)) {
            clefsByPart
                    .computeIfAbsent(
                            new PartKey(count.instrument().getId(), count.partLabel()), key -> new ArrayList<>())
                    .add(count);
        }
        final List<Part> parts = clefsByPart.values().stream()
                .filter(clefs -> share(clefs, sheets) >= OFFERED_SHARE)
                .map(clefs -> {
                    final PartCount most = clefs.stream()
                            .max(Comparator.comparingLong(PartCount::sheets))
                            .orElseThrow();
                    return new Part(
                            most.instrument(), most.partLabel(), most.clef(), share(clefs, sheets) >= USUAL_SHARE);
                })
                .toList();
        return suggestions(basis, (int) sheets, parts);
    }

    private static double share(final List<PartCount> clefs, final long sheets) {
        return (double) clefs.stream().mapToLong(PartCount::sheets).sum() / sheets;
    }

    /** The parts of another sheet. */
    public PartSuggestions ofSheet(final String sheetId, final String otherSheetId) {
        sheetRepository.require(sheetId);
        final SheetMusicEntity other = sheetRepository.require(otherSheetId);
        final List<Part> parts = instrumentationRepository.findBySheet(other.getId()).stream()
                .map(part -> new Part(
                        part.getInstrument(),
                        part.getPartLabel() == null ? "" : part.getPartLabel(),
                        part.getClef(),
                        true))
                .toList();
        return suggestions(Basis.SHEET, 1, parts);
    }

    /**
     * The voices of an ensemble: a part for each voice's own instruments, and the instruments that can
     * stand in for them on offer. Voices have no part labels, so a player's number is still to be added.
     */
    public PartSuggestions ofEnsemble(final String sheetId, final String ensembleId) {
        sheetRepository.require(sheetId);
        final Map<String, Part> byInstrument = new HashMap<>();
        ensembleVoiceRepository
                .findByEnsemble(ensembleRepository.require(ensembleId).getId())
                .stream()
                .flatMap(voice -> voice.getOptions().stream())
                .forEach(option -> byInstrument.merge(
                        option.getInstrument().getId(), toPart(option), (a, b) -> a.usual() ? a : b));
        return suggestions(Basis.ENSEMBLE, null, byInstrument.values());
    }

    private static Part toPart(final VoiceOptionEntity option) {
        final InstrumentEntity instrument = option.getInstrument();
        return new Part(instrument, "", instrument.getDefaultClef(), option.getType() == VoiceOptionType.PRIMARY);
    }

    private PartSuggestions suggestions(final Basis basis, final Integer sheetCount, final Collection<Part> parts) {
        return new PartSuggestions(
                basis,
                sheetCount,
                parts.stream()
                        .sorted(Part.ORDER)
                        .map(part -> new PartSuggestions.Part(
                                instrumentMapper.toDto(part.instrument()),
                                part.label().isEmpty() ? null : part.label(),
                                part.clef(),
                                ScoreOrder.section(part.instrument()),
                                part.usual()))
                        .toList());
    }
}
