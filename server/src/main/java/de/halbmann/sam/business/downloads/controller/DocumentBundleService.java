package de.halbmann.sam.business.downloads.controller;

import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.sheets.DownloadFormat;
import de.halbmann.sam.api.entity.sheets.PhysicalCondition;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.CollectionItemEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.downloads.exporter.PartsExport;
import de.halbmann.sam.business.downloads.exporter.PdfMerger;
import de.halbmann.sam.business.downloads.exporter.ZipBundle;
import de.halbmann.sam.business.downloads.exporter.ZipPartsExporter;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FileContent;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.storage.api.FileSystemWrapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@ApplicationScoped
@Transactional
public class DocumentBundleService {

    /** Far more than any real selection (a set of parts is a few dozen files); keeps a request bounded. */
    public static final int MAX_BATCH_DOCUMENTS = 200;

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    SheetCollectionRepository sheetCollectionRepository;

    @Inject
    AttachmentRepository attachmentRepository;

    @Inject
    DownloadNames downloadNames;

    public List<MergedPdfEntry> buildMergeEntriesForSheet(
            String sheetId, AttachmentType type, boolean includeInstrumentations) {
        SheetMusicEntity sheet = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheet == null) {
            return List.of();
        }

        List<MergedPdfEntry> entries = new ArrayList<>();

        sheet.getAttachments().stream()
                .filter(a -> type == null || type == a.getType())
                .map(a -> new MergedPdfEntry(a, a.getDisplayName()))
                .forEach(entries::add);

        if (includeInstrumentations) {
            sheet.getInstrumentations().stream()
                    .sorted(InstrumentationEntity.ORDER)
                    .forEach(instr -> {
                        String label = instr.label();
                        instr.getAttachments().stream()
                                .filter(a -> type == null || type == a.getType())
                                .map(a -> new MergedPdfEntry(a, label))
                                .forEach(entries::add);
                    });
        }

        return Collections.unmodifiableList(entries);
    }

    public List<MergedPdfEntry> buildMergeEntriesForInstrumentation(String instrumentationId, AttachmentType type) {
        InstrumentationEntity instr = instrumentationRepository.findById(UUID.fromString(instrumentationId));
        if (instr == null) {
            return List.of();
        }
        String label = instr.label();
        return instr.getAttachments().stream()
                .filter(a -> type == null || type == a.getType())
                .map(a -> new MergedPdfEntry(a, label))
                .toList();
    }

    /** The attachments with the given IDs, each once. At most {@link #MAX_BATCH_DOCUMENTS}. */
    public List<MergedPdfEntry> buildMergeEntriesById(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        List<UUID> distinctIds = ids.stream().distinct().toList();
        if (distinctIds.size() > MAX_BATCH_DOCUMENTS) {
            throw new ValidationException("A download can hold at most " + MAX_BATCH_DOCUMENTS + " documents");
        }
        return distinctIds.stream()
                .map(id -> attachmentRepository.findByIdOptional(id).orElse(null))
                .filter(Objects::nonNull)
                .map(a -> new MergedPdfEntry(a, a.getDisplayName()))
                .toList();
    }

    /** A ZIP of the given attachments, each named by {@link DownloadNames}. */
    public StreamWriter buildZip(List<AttachmentEntity> attachments, Locale locale) {
        return ZipBundle.of(attachments.stream()
                .filter(att -> att.getDocument() != null)
                .map(att -> zipEntry(downloadNames.forAttachment(att, locale), att))
                .toList());
    }

    private ZipBundle.Entry zipEntry(String name, AttachmentEntity attachment) {
        return new ZipBundle.Entry(name, content(attachment));
    }

    /** The attachment's stored file. Keeps only its path, as it is opened after the transaction. */
    private FileContent content(AttachmentEntity attachment) {
        String path = attachment.getDocument().getPath();
        return () -> filesystem.openForRead(path);
    }

    /**
     * A ZIP of the sheet's own files and those of its parts, as far as the predicates accept them;
     * {@code null} when there are none.
     */
    public StreamWriter buildZipForSheet(
            String sheetId,
            Predicate<AttachmentEntity> sheetDocument,
            Predicate<AttachmentEntity> partDocument,
            Locale locale) {
        SheetMusicEntity sheet = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheet == null) {
            return null;
        }
        List<ZipBundle.Entry> sheetFiles = sheet.getAttachments().stream()
                .filter(sheetDocument)
                .filter(a -> a.getDocument() != null)
                .map(a -> zipEntry(downloadNames.forSheet(sheet, a, locale), a))
                .toList();
        List<ZipBundle.Entry> instrumentationFiles = sheet.getInstrumentations().stream()
                .sorted(InstrumentationEntity.ORDER)
                .flatMap(instr -> instr.getAttachments().stream()
                        .filter(partDocument)
                        .filter(a -> a.getDocument() != null)
                        .map(a -> zipEntry(downloadNames.forInstrumentation(sheet, instr, a, locale), a)))
                .toList();
        List<ZipBundle.Entry> files = Stream.concat(sheetFiles.stream(), instrumentationFiles.stream())
                .toList();
        return files.isEmpty() ? null : ZipBundle.of(files);
    }

    /**
     * A ZIP of the files of the collection's parts that {@code included} accepts (e.g. a share link's
     * instruments), as far as {@code document} accepts them; {@code null} when there are none.
     */
    public StreamWriter buildZipForCollectionInstrumentations(
            String collectionId,
            Predicate<InstrumentationEntity> included,
            Predicate<AttachmentEntity> document,
            Locale locale) {
        return collectionParts(collectionId, sheet -> true, included, document, locale)
                .filter(parts -> !parts.files().isEmpty())
                .map(ZipPartsExporter::zip)
                .orElse(null);
    }

    /**
     * The collection's pieces that {@code listed} accepts, in setlist order, also those without a
     * file; of each the parts that {@code included} accepts, with their files as far as {@code
     * document} accepts them. Named after the collection. Empty when the collection doesn't exist.
     */
    public Optional<PartsExport> collectionParts(
            String collectionId,
            Predicate<SheetMusicEntity> listed,
            Predicate<InstrumentationEntity> included,
            Predicate<AttachmentEntity> document,
            Locale locale) {
        UUID id = UUID.fromString(collectionId);
        return sheetCollectionRepository.findByIdOptional(id).map(collection -> {
            List<PartsExport.Piece> pieces = collectionPieces(collection).stream()
                    .filter(piece -> listed.test(piece.sheet()))
                    .map(piece -> new PartsExport.Piece(
                            piece.position(),
                            piece.sheet().getTitle(),
                            piece.sheet().composerName(),
                            piece.sheet().getInstrumentations().stream()
                                    .filter(included)
                                    .sorted(InstrumentationEntity.ORDER)
                                    .map(part -> exportPart(piece.sheet(), part, document, locale))
                                    .toList()))
                    .toList();
            return new PartsExport(
                    collection.getName(), collection.getDate(), downloadNames.forCollectionBundle(id), pieces);
        });
    }

    private PartsExport.Part exportPart(
            SheetMusicEntity sheet, InstrumentationEntity part, Predicate<AttachmentEntity> document, Locale locale) {
        List<PartsExport.PartFile> files = part.getAttachments().stream()
                .filter(document)
                .filter(a -> a.getDocument() != null)
                .map(a -> new PartsExport.PartFile(
                        a.getDocument().getId(),
                        downloadNames.forInstrumentation(sheet, part, a, locale),
                        a.getDocument().getMimeType(),
                        content(a)))
                .toList();
        return new PartsExport.Part(part.label(), part.getPhysicalCondition() == PhysicalCondition.LOST, files);
    }

    /** A piece with its position in the setlist: the item's identifier, or its number among the pieces. */
    private record CollectionPiece(String position, SheetMusicEntity sheet) {}

    private static List<CollectionPiece> collectionPieces(SheetCollectionEntity collection) {
        List<CollectionPiece> pieces = new ArrayList<>();
        int number = 0;
        for (CollectionItemEntity item : collection.getItems()) {
            if (!(item instanceof SheetCollectionItemEntity sheetItem) || sheetItem.getSheet() == null) {
                continue;
            }
            number++;
            String position = sheetItem.getIdentifier() != null
                            && !sheetItem.getIdentifier().isBlank()
                    ? sheetItem.getIdentifier()
                    : String.format("%02d", number);
            pieces.add(new CollectionPiece(position, sheetItem.getSheet()));
        }
        return pieces;
    }

    /**
     * The entries as one merged PDF when {@code format} asks for it and they include PDFs, else as a
     * ZIP; named {@code baseName} plus the extension.
     */
    public ExportResult bundle(List<MergedPdfEntry> entries, DownloadFormat format, String baseName, Locale locale) {
        if (format == DownloadFormat.MERGED_PDF) {
            StreamWriter pdf = PdfMerger.merge(
                    entries.stream()
                            .filter(entry -> entry.attachment().getDocument() != null)
                            .map(entry -> new PdfMerger.Source(
                                    entry.bookmarkLabel(),
                                    entry.attachment().getDocument().getMimeType(),
                                    content(entry.attachment())))
                            .toList(),
                    locale);
            if (pdf != null) {
                return new ExportResult(pdf, baseName + ".pdf", PdfMerger.PDF);
            }
            log.info("No PDF attachments found for merged-pdf request — falling back to ZIP");
        }
        List<AttachmentEntity> attachments =
                entries.stream().map(MergedPdfEntry::attachment).toList();
        return new ExportResult(buildZip(attachments, locale), baseName + ".zip", "application/zip");
    }
}
