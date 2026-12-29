package de.halbmann.sam.classification.controller;

import de.halbmann.sam.EnvConsts;
import de.halbmann.sam.api.entity.classification.ClassificationApplyRequest;
import de.halbmann.sam.api.entity.classification.ClassificationApplyResult;
import de.halbmann.sam.api.entity.classification.ClassificationStatus;
import de.halbmann.sam.api.entity.classification.ClassifiedField;
import de.halbmann.sam.api.entity.classification.SheetClassification;
import de.halbmann.sam.api.entity.documents.*;
import de.halbmann.sam.api.entity.instruments.InstrumentMatch;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.persons.boundary.PersonRepository;
import de.halbmann.sam.business.persons.controller.PersonService;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.shared.event.SheetPartsChanged;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.classification.boundary.ClassificationAgent;
import de.halbmann.sam.classification.boundary.ClassificationService;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult;
import de.halbmann.storage.api.FileSystemWrapper;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Orchestrates AI-based document classification and entity resolution/creation.
 *
 * <p>Two-step workflow:
 *
 * <ol>
 *   <li>{@link #classify} — runs AI analysis on the stored file, pre-matches existing entities,
 *       and builds a pre-filled {@link ClassificationApplyRequest} for user review (Option A). When
 *       {@code sam.classification.agentic=true}, a second agentic AI pass autonomously resolves
 *       entities via tool calls (Option B).
 *   <li>{@link #apply} — creates/resolves entities and links the document as an attachment.
 * </ol>
 *
 * <p>Only {@link #apply} runs in a transaction. {@link #classify} is read-only and spends most of
 * its time waiting for the LLM, so it deliberately runs without one: a transaction would hold a
 * database connection for the whole model call and could hit the transaction timeout.
 */
@Slf4j
@ApplicationScoped
public class DocumentClassificationService {

    @Inject
    ClassificationService classificationService;

    @Inject
    ClassificationAgent classificationAgent;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    PersonRepository personRepository;

    @Inject
    PersonService personService;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    SheetService sheetService;

    @Inject
    Event<SheetPartsChanged> sheetPartsChanged;

    @Inject
    AttachmentRepository attachmentRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    MeterRegistry registry;

    @ConfigProperty(name = EnvConsts.CLASSIFICATION_AGENTIC, defaultValue = "false")
    boolean agenticMode;

    /**
     * Runs AI classification on the stored document and pre-matches existing entities by name/title.
     *
     * @param id a document's ID, or an attachment's for its document
     */
    public SheetClassification classify(UUID id) {
        UUID documentId = attachmentRepository
                .findByIdOptional(id)
                .map(AttachmentEntity::getDocument)
                .map(DocumentEntity::getId)
                .orElse(id);
        DocumentEntity doc = documentRepository.require(documentId);

        log.info("Classifying document {} ({})", documentId, doc.getMimeType());

        String docType = "application/pdf".equals(doc.getMimeType()) ? "pdf" : "image";
        SheetAnalyzerResult result;
        try (InputStream stream = filesystem.openForRead(doc.getPath())) {
            if ("application/pdf".equals(doc.getMimeType())) {
                result = classificationService.analyzePdf(stream);
            } else {
                result = classificationService.analyzeImage(stream);
            }
        } catch (IOException e) {
            throw new RuntimeException("Failed to read document for classification", e);
        }

        registry.counter("sam.documents.classified", "type", docType, "agentic", String.valueOf(agenticMode))
                .increment();

        log.info("Classification result for {}: title={}, composer={}", documentId, result.title(), result.composer());

        // Pre-match existing persons
        UUID matchedComposerId = matchPerson(result.composer());
        UUID matchedArrangerId = matchPerson(result.arranger());

        // Pre-match existing instruments via trigram similarity; among equal names the detected
        // transposition decides
        SheetAnalyzerResult.InstrumentationAnalyzerResult instr = result.instrumentation();
        InstrumentCandidates.Ranked ranked = InstrumentCandidates.rank(
                instr != null && instr.instrumentName() != null
                        ? instrumentRepository.findCandidates(instr.instrumentName(), 0.3, 5)
                        : List.of(),
                InstrumentCandidates.detect(instr));
        List<InstrumentMatch> instrumentCandidates = ranked.candidates();

        // Pre-match existing sheets by title; among equal titles composer and arranger decide
        SheetCandidates.Ranked sheets = SheetCandidates.rank(
                result.title() != null && !result.title().isBlank()
                        ? sheetRepository.findMatches(result.title().strip(), 0.3, 20)
                        : List.of(),
                result.title(),
                result.composer(),
                result.arranger());
        UUID matchedSheetId = sheets.match() != null ? sheets.match().id() : null;
        String matchedSheetTitle = sheets.match() != null ? sheets.match().title() : null;

        // Build pre-filled suggestion (Option A), optionally replaced by agentic resolution (Option B)
        ClassificationApplyRequest suggested =
                buildSuggestion(result, matchedComposerId, matchedArrangerId, matchedSheetId, ranked);

        if (agenticMode) {
            suggested = resolveWithAgent(result, suggested);
        }

        return new SheetClassification(
                documentId,
                ClassificationStatus.CLASSIFIED,
                result.title(),
                result.subtitle(),
                result.publisher(),
                result.composer(),
                result.arranger(),
                result.genre(),
                result.yearOfComposition(),
                result.edition(),
                result.iswc(),
                instr != null ? instr.instrumentName() : null,
                instr != null ? instr.partLabel() : null,
                instr != null ? instr.transposition() : null,
                instr != null ? instr.clef() : null,
                instr != null ? instr.notationType() : null,
                matchedSheetId,
                matchedSheetTitle,
                matchedComposerId,
                matchedArrangerId,
                sheets.candidates(),
                instrumentCandidates,
                uncertainFields(result),
                suggested);
    }

    /** The fields the model named as unsure, without unknown names and fields it left empty. */
    static List<ClassifiedField> uncertainFields(SheetAnalyzerResult result) {
        if (result.uncertainFields() == null) {
            return List.of();
        }
        Set<String> named = result.uncertainFields().stream()
                .filter(Objects::nonNull)
                .map(name -> name.strip().toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());
        return Arrays.stream(ClassifiedField.values())
                .filter(field -> named.contains(field.name()) && detected(result, field))
                .toList();
    }

    private static boolean detected(SheetAnalyzerResult result, ClassifiedField field) {
        SheetAnalyzerResult.InstrumentationAnalyzerResult instr = result.instrumentation();
        String value =
                switch (field) {
                    case TITLE -> result.title();
                    case SUBTITLE -> result.subtitle();
                    case PUBLISHER -> result.publisher();
                    case COMPOSER -> result.composer();
                    case ARRANGER -> result.arranger();
                    case GENRE -> result.genre();
                    case YEAR_OF_COMPOSITION -> Objects.toString(result.yearOfComposition(), null);
                    case EDITION -> result.edition();
                    case INSTRUMENT -> instr != null ? instr.instrumentName() : null;
                    case PART_LABEL -> instr != null ? partLabel(instr) : null;
                };
        return value != null && !value.isBlank();
    }

    /** The part label, or the part number if there is none. */
    private static String partLabel(SheetAnalyzerResult.InstrumentationAnalyzerResult instr) {
        return instr.partLabel() != null && !instr.partLabel().isBlank() ? instr.partLabel() : instr.partNumber();
    }

    /**
     * Resolves or creates entities based on the reviewed classification request and links the
     * document as an attachment to the resulting sheet or instrumentation. A part of another sheet
     * than the one given is not found (404), one that has the document already is refused (409), and
     * nothing is created.
     */
    @Transactional
    public ClassificationApplyResult apply(UUID documentId, ClassificationApplyRequest request) {
        DocumentEntity document = documentRepository.require(documentId);

        SheetMusicEntity sheet = resolveSheet(request);
        InstrumentationEntity instrumentation = resolveInstrumentation(request, sheet);
        addTags(sheet, request.getTags());
        addNotes(sheet, request.getNotes());
        Set<AttachmentEntity> present =
                instrumentation != null ? instrumentation.getAttachments() : sheet.getAttachments();
        if (present != null) {
            AttachmentLinkService.requireNotAmong(present, document);
        }

        AttachmentEntity attachment = new AttachmentEntity();
        attachment.setType(
                request.getAttachmentType() != null ? request.getAttachmentType() : AttachmentType.UNSPECIFIED);
        attachment.setDisplayName(document.getFilename());
        attachment.setDocument(document);
        documentRepository.incrementRefCount(document);
        attachmentRepository.persistAndFlush(attachment);

        if (instrumentation != null) {
            if (instrumentation.getAttachments() == null) {
                instrumentation.setAttachments(new HashSet<>());
            }
            instrumentation.getAttachments().add(attachment);
        } else {
            if (sheet.getAttachments() == null) {
                sheet.setAttachments(new HashSet<>());
            }
            sheet.getAttachments().add(attachment);
            sheetRepository.persist(sheet);
        }

        boolean newSheet = request.getSheetId() == null;
        boolean newInstrumentation = instrumentation != null;
        registry.counter(
                        "sam.documents.applied",
                        "new_sheet",
                        String.valueOf(newSheet),
                        "with_instrumentation",
                        String.valueOf(newInstrumentation))
                .increment();

        log.info(
                "Applied classification for document {}: sheet={}, instrumentation={}, attachment={}",
                documentId,
                sheet.getId(),
                instrumentation != null ? instrumentation.getId() : null,
                attachment.getId());

        return new ClassificationApplyResult(
                sheet.getId(), instrumentation != null ? instrumentation.getId() : null, attachment.getId());
    }

    // -------------------------------------------------------------------------
    // Suggestion building (Option A)
    // -------------------------------------------------------------------------

    /**
     * Builds a pre-filled {@link ClassificationApplyRequest} from classification results and
     * pre-matched entity candidates. The user can review and adjust before calling apply.
     */
    private ClassificationApplyRequest buildSuggestion(
            SheetAnalyzerResult result,
            UUID matchedComposerId,
            UUID matchedArrangerId,
            UUID matchedSheetId,
            InstrumentCandidates.Ranked instrumentCandidates) {

        ClassificationApplyRequest req = new ClassificationApplyRequest();

        // Sheet
        req.setSheetId(matchedSheetId);
        req.setTitle(result.title());
        req.setSubtitle(result.subtitle());
        req.setPublisher(result.publisher());
        req.setYearOfComposition(result.yearOfComposition());
        req.setEdition(result.edition());
        req.setIswc(result.iswc());

        if (result.documentType() != null) {
            req.setAttachmentType(
                    switch (result.documentType()) {
                        case PART -> AttachmentType.PART;
                        case SCORE -> AttachmentType.FULL_SCORE;
                    });
        }

        // Genre — map string to enum best-effort
        if (result.genre() != null) {
            try {
                req.setGenre(
                        Genre.valueOf(result.genre().toUpperCase(Locale.ROOT).replace(' ', '_')));
            } catch (IllegalArgumentException ignored) {
                // leave null if no matching enum constant
            }
        }

        // Composer
        if (matchedComposerId != null) {
            req.setComposerId(matchedComposerId);
        } else {
            req.setComposerName(result.composer());
        }

        // Arranger
        if (matchedArrangerId != null) {
            req.setArrangerId(matchedArrangerId);
        } else {
            req.setArrangerName(result.arranger());
        }

        // Instrument — use top candidate if score is high enough; if several match equally and the
        // transposition picks none, suggest neither an instrument nor a new one: the user chooses
        SheetAnalyzerResult.InstrumentationAnalyzerResult instr = result.instrumentation();
        if (instr != null) {
            req.setPartLabel(partLabel(instr));
            req.setClef(instr.clef());
            req.setNotationType(instr.notationType());

            List<InstrumentMatch> candidates = instrumentCandidates.candidates();
            if (!instrumentCandidates.ambiguous()) {
                if (!candidates.isEmpty() && candidates.getFirst().score() >= 0.5) {
                    req.setInstrumentId(candidates.getFirst().id());
                } else {
                    req.setInstrumentName(instr.instrumentName());
                }
            }
        }

        return req;
    }

    // -------------------------------------------------------------------------
    // Agentic resolution (Option B)
    // -------------------------------------------------------------------------

    /**
     * Uses the {@link ClassificationAgent} to autonomously resolve entity references via tool calls.
     * Falls back to the pre-built suggestion on any error.
     */
    private ClassificationApplyRequest resolveWithAgent(
            SheetAnalyzerResult result, ClassificationApplyRequest fallback) {
        try {
            String metadata = toDescription(result);
            log.debug("Running agentic classification with metadata:\n{}", metadata);
            ClassificationApplyRequest resolved = classificationAgent.resolve(metadata);
            if (resolved == null) {
                log.warn("Agentic classification returned nothing, falling back to pre-filled suggestion");
                return fallback;
            }
            log.info("Agentic classification resolved successfully");
            return dropUnknownIds(resolved, fallback);
        } catch (Exception e) {
            log.warn("Agentic classification failed, falling back to pre-filled suggestion: {}", e.getMessage());
            return fallback;
        }
    }

    /**
     * The agent may return IDs it never got from a tool (hallucinated or garbled). Every ID that
     * doesn't exist is replaced by the pre-filled suggestion's value for that field, so apply
     * neither fails on an unknown sheet nor silently drops a composer, arranger or instrument.
     */
    ClassificationApplyRequest dropUnknownIds(
            ClassificationApplyRequest resolved, ClassificationApplyRequest fallback) {
        // The agent has no tool that lists a sheet's parts, so this one can only be made up
        resolved.setInstrumentationId(null);
        // Tags and notes are the user's own words, not something to read from the scan
        resolved.setTags(null);
        resolved.setNotes(null);
        // The analyzer saw the scan, the agent only what it found there
        resolved.setAttachmentType(fallback.getAttachmentType());
        if (resolved.getSheetId() != null
                && sheetRepository.findByIdOptional(resolved.getSheetId()).isEmpty()) {
            warnUnknownId("sheet", resolved.getSheetId());
            resolved.setSheetId(fallback.getSheetId());
        }
        if (resolved.getComposerId() != null
                && personRepository.findByIdOptional(resolved.getComposerId()).isEmpty()) {
            warnUnknownId("composer", resolved.getComposerId());
            resolved.setComposerId(fallback.getComposerId());
            if (resolved.getComposerName() == null) {
                resolved.setComposerName(fallback.getComposerName());
            }
        }
        if (resolved.getArrangerId() != null
                && personRepository.findByIdOptional(resolved.getArrangerId()).isEmpty()) {
            warnUnknownId("arranger", resolved.getArrangerId());
            resolved.setArrangerId(fallback.getArrangerId());
            if (resolved.getArrangerName() == null) {
                resolved.setArrangerName(fallback.getArrangerName());
            }
        }
        if (resolved.getInstrumentId() != null
                && instrumentRepository
                        .findByIdOptional(resolved.getInstrumentId())
                        .isEmpty()) {
            warnUnknownId("instrument", resolved.getInstrumentId());
            resolved.setInstrumentId(fallback.getInstrumentId());
            if (resolved.getInstrumentName() == null) {
                resolved.setInstrumentName(fallback.getInstrumentName());
            }
        }
        return resolved;
    }

    private static void warnUnknownId(String field, Object id) {
        log.atWarn().log(() -> "Agent returned unknown " + field + " " + id + ", using pre-filled suggestion");
    }

    /**
     * Formats a {@link SheetAnalyzerResult} as a human-readable text block for the agent prompt.
     */
    private static String toDescription(SheetAnalyzerResult r) {
        StringBuilder sb = new StringBuilder();
        appendIfPresent(sb, "Title", r.title());
        appendIfPresent(sb, "Subtitle", r.subtitle());
        appendIfPresent(sb, "Publisher", r.publisher());
        appendIfPresent(sb, "Composer", r.composer());
        appendIfPresent(sb, "Arranger", r.arranger());
        appendIfPresent(sb, "Genre", r.genre());
        if (r.yearOfComposition() != null) {
            sb.append("Year: ").append(r.yearOfComposition()).append("\n");
        }
        appendIfPresent(sb, "Edition", r.edition());
        appendIfPresent(sb, "ISWC", r.iswc());
        if (r.instrumentation() != null) {
            SheetAnalyzerResult.InstrumentationAnalyzerResult i = r.instrumentation();
            appendIfPresent(sb, "Instrument", i.instrumentName());
            appendIfPresent(sb, "Part label", i.partLabel());
            appendIfPresent(sb, "Part number", i.partNumber());
            appendIfPresent(sb, "Transposition", i.transposition());
            if (i.clef() != null) {
                sb.append("Clef: ").append(i.clef()).append("\n");
            }
            if (i.notationType() != null) {
                sb.append("Notation type: ").append(i.notationType()).append("\n");
            }
        }
        return sb.toString().trim();
    }

    private static void appendIfPresent(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) {
            sb.append(label).append(": ").append(value).append("\n");
        }
    }

    // -------------------------------------------------------------------------
    // Entity resolution helpers
    // -------------------------------------------------------------------------

    private UUID matchPerson(String name) {
        if (name == null || name.isBlank()) {
            return null;
        }
        return personRepository.findByName(name).map(PersonEntity::getId).orElse(null);
    }

    /**
     * The chosen sheet, or a new one. Composer and arranger are resolved, and created if new, only
     * for a new sheet: an existing sheet keeps its own, so a person created for it would stay unused.
     * A new sheet the archive already has is refused (409).
     */
    private SheetMusicEntity resolveSheet(ClassificationApplyRequest request) {
        if (request.getSheetId() != null) {
            return sheetRepository.require(request.getSheetId());
        }

        PersonEntity composer = personService.resolveOrCreate(request.getComposerId(), request.getComposerName());
        PersonEntity arranger = personService.resolveOrCreate(request.getArrangerId(), request.getArrangerName());
        SheetMusicEntity sheet = new SheetMusicEntity();
        sheet.setTitle(request.getTitle() != null && !request.getTitle().isBlank() ? request.getTitle() : "Unknown");
        sheet.setSubtitle(request.getSubtitle());
        sheet.setPublisher(request.getPublisher());
        sheet.setComposer(composer);
        sheet.setArranger(arranger);
        sheet.setYearOfComposition(request.getYearOfComposition());
        sheet.setEdition(request.getEdition());
        sheet.setIswc(request.getIswc());
        sheet.setGenre(request.getGenre());
        sheetService.persistNew(sheet);
        return sheet;
    }

    /** Adds to the tags the sheet has; stored in lower case like those of the sheet form. */
    private static void addTags(SheetMusicEntity sheet, List<String> tags) {
        if (tags == null) {
            return;
        }
        tags.stream()
                .filter(tag -> tag != null && !tag.isBlank())
                .map(tag -> tag.strip().toLowerCase(Locale.ROOT))
                .forEach(sheet.getTags()::add);
    }

    /** Adds to the notes the sheet has, never replaces them. */
    private static void addNotes(SheetMusicEntity sheet, String notes) {
        if (notes == null || notes.isBlank()) {
            return;
        }
        String present = sheet.getAdditionalNotes();
        sheet.setAdditionalNotes(
                present == null || present.isBlank() ? notes.strip() : present.stripTrailing() + "\n" + notes.strip());
    }

    /**
     * The chosen part of the sheet as it is, a new part if an instrument is given, or {@code null}
     * for a document of the sheet itself.
     */
    private InstrumentationEntity resolveInstrumentation(ClassificationApplyRequest request, SheetMusicEntity sheet) {
        UUID partId = request.getInstrumentationId();
        if (partId != null) {
            return instrumentationRepository
                    .findByIdOptional(partId)
                    .filter(part ->
                            part.getSheet() != null && part.getSheet().getId().equals(sheet.getId()))
                    .orElseThrow(() -> new EntityNotFoundException("Instrumentation", partId.toString()));
        }

        InstrumentEntity instrument = resolveInstrument(request.getInstrumentId(), request.getInstrumentName());
        if (instrument == null) {
            return null;
        }
        InstrumentationEntity instrumentation = new InstrumentationEntity();
        instrumentation.setInstrument(instrument);
        instrumentation.setPartLabel(request.getPartLabel());
        instrumentation.setClef(request.getClef());
        instrumentation.setNotationType(request.getNotationType());
        instrumentation.setSheet(sheet);
        sheet.getInstrumentations().add(instrumentation);
        instrumentationRepository.persistAndFlush(instrumentation);
        sheetPartsChanged.fire(new SheetPartsChanged(sheet.getId()));
        return instrumentation;
    }

    private InstrumentEntity resolveInstrument(String id, String name) {
        if (id != null) {
            return instrumentRepository.findByIdOptional(id).orElse(null);
        }
        if (name != null && !name.isBlank()) {
            return instrumentRepository.findByName(name).orElseGet(() -> {
                InstrumentEntity inst = new InstrumentEntity();
                inst.setId(uniqueInstrumentId(name));
                inst.setName(name);
                inst.setDisplayName(name);
                instrumentRepository.persist(inst);
                return inst;
            });
        }
        return null;
    }

    /** {@link #instrumentSlug} plus a numeric suffix if an instrument already uses that ID. */
    private String uniqueInstrumentId(String name) {
        String base = instrumentSlug(name);
        String id = base;
        for (int n = 2; instrumentRepository.findByIdOptional(id).isPresent(); n++) {
            id = base + "-" + n;
        }
        return id;
    }

    /**
     * Readable ASCII ID for a new instrument: "Flügelhorn" → {@code flugelhorn}, "Horn in F (1)" →
     * {@code horn-in-f-1}. Diacritics are stripped rather than dropped (they used to produce
     * {@code fl-gelhorn}), and a name without any ASCII letters/digits yields {@code instrument}
     * instead of an empty primary key.
     */
    static String instrumentSlug(String name) {
        String ascii = Normalizer.normalize(name.replace("ß", "ss"), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        String slug = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
        // Trim the (at most one) leading/trailing hyphen without a regex: "^-+|-+$" on the
        // user-provided name is a polynomial-time pattern (ReDoS on long runs of '-')
        int start = 0;
        int end = slug.length();
        while (start < end && slug.charAt(start) == '-') {
            start++;
        }
        while (end > start && slug.charAt(end - 1) == '-') {
            end--;
        }
        slug = slug.substring(start, end);
        return slug.isEmpty() ? "instrument" : slug;
    }
}
