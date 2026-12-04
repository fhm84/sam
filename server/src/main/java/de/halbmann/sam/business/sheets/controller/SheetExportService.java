package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.sheets.ExportFormat;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.collections.controller.SheetCollectionService.TextItemAttachment;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.StreamWriter;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.storage.api.FileSystemWrapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.json.bind.Jsonb;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@ApplicationScoped
@Transactional
public class SheetExportService {

    @Inject
    SheetService sheetService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    Jsonb jsonb;

    /** The sheet as the caller sees it, their own favourite flag included. */
    private SheetMusic sheet(final String sheetId) {
        return sheetService.getSheetForCaller(sheetId);
    }

    public ExportResult exportSheet(String sheetId, ExportFormat format) {
        SheetMusic sheet = sheet(sheetId);
        String safeName = FilenameUtils.safeName(sheet.getTitle(), "sheet");

        if (format == ExportFormat.JSON) {
            String json = jsonb.toJson(sheet);
            return new ExportResult(
                    out -> out.write(json.getBytes(StandardCharsets.UTF_8)), safeName + ".json", "application/json");
        }

        if (format == ExportFormat.CSV) {
            String csv = buildCsv(List.of(sheet));
            return new ExportResult(
                    out -> out.write(csv.getBytes(StandardCharsets.UTF_8)),
                    safeName + ".csv",
                    "text/csv; charset=UTF-8");
        }

        // Pre-load within transaction so the lambda only needs file I/O
        String metadataJson = jsonb.toJson(sheet);
        List<AttachmentEntity> attachments = collectSheetAttachments(sheetId);
        return new ExportResult(buildSheetZip(metadataJson, attachments), safeName + ".zip", "application/zip");
    }

    public ExportResult exportCollection(
            String collectionId, ExportFormat format, boolean includeTextItems, boolean includeTextAttachments) {
        SheetCollection collection = collectionService.load(collectionId);
        // A collection the caller sees can hold sheets they don't read (a private draft with
        // unreleased sheets): those stay out of the export. All sheets in one go, not one by one.
        Map<UUID, SheetMusic> sheets = sheetService
                .getReadableSheetsForCaller(collection.getItems().stream()
                        .filter(item -> item.getType() == CollectionItemType.SHEET)
                        .map(CollectionItem::getSheetId)
                        .toList())
                .stream()
                .collect(Collectors.toMap(SheetMusic::getId, sheet -> sheet));
        collection.setItems(collection.getItems().stream()
                .filter(item -> item.getType() != CollectionItemType.SHEET || sheets.containsKey(item.getSheetId()))
                .toList());
        String safeName = FilenameUtils.safeName(collection.getName(), "collection");

        if (format == ExportFormat.JSON) {
            SheetCollection exported = includeTextItems ? collection : withoutTextItems(collection);
            String json = jsonb.toJson(exported);
            return new ExportResult(
                    out -> out.write(json.getBytes(StandardCharsets.UTF_8)), safeName + ".json", "application/json");
        }

        if (format == ExportFormat.CSV) {
            String csv = buildCsv(collection.getItems().stream()
                    .filter(i -> i.getType() == CollectionItemType.SHEET)
                    .map(cs -> sheets.get(cs.getSheetId()))
                    .toList());
            return new ExportResult(
                    out -> out.write(csv.getBytes(StandardCharsets.UTF_8)),
                    safeName + ".csv",
                    "text/csv; charset=UTF-8");
        }

        List<TextItemAttachment> textAttachments =
                includeTextAttachments ? collectionService.getTextItemAttachments(collectionId) : List.of();
        return new ExportResult(
                buildCollectionZip(collection, sheets, textAttachments), safeName + ".zip", "application/zip");
    }

    private static SheetCollection withoutTextItems(SheetCollection collection) {
        SheetCollection copy = new SheetCollection();
        copy.setId(collection.getId());
        copy.setName(collection.getName());
        copy.setDescription(collection.getDescription());
        copy.setType(collection.getType());
        copy.setDate(collection.getDate());
        copy.setItems(collection.getItems().stream()
                .filter(i -> i.getType() == CollectionItemType.SHEET)
                .toList());
        return copy;
    }

    // ── ZIP builders ─────────────────────────────────────────────────────────

    private StreamWriter buildSheetZip(String metadataJson, List<AttachmentEntity> attachments) {
        return outputStream -> {
            try (ZipOutputStream zip = new ZipOutputStream(outputStream, StandardCharsets.UTF_8)) {
                zip.putNextEntry(new ZipEntry("sheet.json"));
                zip.write(metadataJson.getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
                writeAttachmentsToZip(zip, "documents/", attachments);
            }
        };
    }

    private StreamWriter buildCollectionZip(
            SheetCollection collection, Map<UUID, SheetMusic> sheets, List<TextItemAttachment> textAttachments) {
        record SheetExport(String folder, String metadataJson, List<AttachmentEntity> attachments) {}

        String collectionJson = jsonb.toJson(collection);
        List<SheetExport> exports = new ArrayList<>();
        int index = 1;
        for (CollectionItem cs : collection.getItems()) {
            if (cs.getType() != CollectionItemType.SHEET) {
                continue;
            }
            SheetMusic sheet = sheets.get(cs.getSheetId());
            String identifier =
                    cs.getIdentifier() != null && !cs.getIdentifier().isBlank()
                            ? cs.getIdentifier()
                            : String.format("%02d", index);
            String folder = FilenameUtils.safeName(identifier + " - " + sheet.getTitle(), identifier);
            List<AttachmentEntity> attachments =
                    collectSheetAttachments(cs.getSheetId().toString());
            exports.add(new SheetExport(folder, jsonb.toJson(sheet), attachments));
            index++;
        }

        return outputStream -> {
            try (ZipOutputStream zip = new ZipOutputStream(outputStream, StandardCharsets.UTF_8)) {
                zip.putNextEntry(new ZipEntry("collection.json"));
                zip.write(collectionJson.getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();

                Set<String> usedFolders = new LinkedHashSet<>();
                for (SheetExport se : exports) {
                    String folder = FilenameUtils.uniqueZipName(se.folder(), usedFolders) + "/";
                    zip.putNextEntry(new ZipEntry(folder + "sheet.json"));
                    zip.write(se.metadataJson().getBytes(StandardCharsets.UTF_8));
                    zip.closeEntry();
                    writeAttachmentsToZip(zip, folder + "documents/", se.attachments());
                }

                if (!textAttachments.isEmpty()) {
                    Set<String> usedNames = new LinkedHashSet<>();
                    for (TextItemAttachment ta : textAttachments) {
                        if (ta.attachment().getDocument() == null) {
                            continue;
                        }
                        String prefix =
                                ta.identifier().isBlank() ? "" : FilenameUtils.safeName(ta.identifier(), "_") + " - ";
                        String entryName = "Programmnotizen/"
                                + FilenameUtils.uniqueZipName(
                                        prefix + ta.attachment().getDisplayName(), usedNames);
                        zip.putNextEntry(new ZipEntry(entryName));
                        try (InputStream in = filesystem.openForRead(
                                ta.attachment().getDocument().getPath())) {
                            in.transferTo(zip);
                        }
                        zip.closeEntry();
                    }
                }
            }
        };
    }

    private void writeAttachmentsToZip(ZipOutputStream zip, String prefix, List<AttachmentEntity> attachments)
            throws IOException {
        Set<String> usedNames = new LinkedHashSet<>();
        for (AttachmentEntity att : attachments) {
            if (att.getDocument() == null) {
                continue;
            }
            String entryName = prefix + FilenameUtils.uniqueZipName(att.getDisplayName(), usedNames);
            zip.putNextEntry(new ZipEntry(entryName));
            try (InputStream in = filesystem.openForRead(att.getDocument().getPath())) {
                in.transferTo(zip);
            }
            zip.closeEntry();
        }
    }

    // ── CSV builder ──────────────────────────────────────────────────────────

    private static String buildCsv(List<SheetMusic> sheets) {
        StringBuilder sb = new StringBuilder();
        sb.append("id,title,subtitle,composer,arranger,originalBy,genre,style,difficultyLevel,")
                .append("duration,yearOfComposition,publisher,rating,iswc,gemaWorkNumber,tags\n");
        for (SheetMusic s : sheets) {
            sb.append(csvField(s.getId() != null ? s.getId().toString() : "")).append(',');
            sb.append(csvField(s.getTitle())).append(',');
            sb.append(csvField(s.getSubtitle())).append(',');
            sb.append(csvField(s.getComposer() != null ? s.getComposer().getName() : ""))
                    .append(',');
            sb.append(csvField(s.getArranger() != null ? s.getArranger().getName() : ""))
                    .append(',');
            sb.append(csvField(s.getOriginalBy())).append(',');
            sb.append(csvField(s.getGenre() != null ? s.getGenre().name() : "")).append(',');
            sb.append(csvField(s.getStyle() != null ? s.getStyle().name() : "")).append(',');
            sb.append(csvField(
                            s.getDifficultyLevel() != null
                                    ? s.getDifficultyLevel().name()
                                    : ""))
                    .append(',');
            sb.append(csvField(s.getDuration() != null ? s.getDuration().toString() : ""))
                    .append(',');
            sb.append(csvField(
                            s.getYearOfComposition() != null
                                    ? s.getYearOfComposition().toString()
                                    : ""))
                    .append(',');
            sb.append(csvField(s.getPublisher())).append(',');
            sb.append(csvField(s.getRating() != null ? s.getRating().toString() : ""))
                    .append(',');
            sb.append(csvField(s.getIswc())).append(',');
            sb.append(csvField(s.getGemaWorkNumber())).append(',');
            sb.append(csvField(s.getTags() != null ? String.join(";", s.getTags()) : ""))
                    .append('\n');
        }
        return sb.toString();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** The sheet's and its parts' files the caller reads (substitutes and guests: their parts). */
    private List<AttachmentEntity> collectSheetAttachments(String sheetId) {
        // The sheet's own documents come first in this list, then each part's: loading them
        // separately as well would pack every sheet-level file twice.
        Predicate<UUID> readable = sheetService.readableAttachmentsOf(sheetId);
        return attachmentLinkService.loadAttachmentEntitiesBySheetInstrumentations(sheetId, null).stream()
                .filter(attachment -> readable.test(attachment.getId()))
                .toList();
    }

    /**
     * One CSV cell. A value starting with {@code = + - @}, a tab or a carriage return gets a leading
     * {@code '}, so spreadsheet programs show it as text instead of running it as a formula (titles
     * can come from the AI reading a PDF). Quoted when it holds a comma, semicolon, quote or line
     * break: Excel in a German locale splits a CSV at semicolons, and an unquoted one would start a
     * new, unchecked cell.
     */
    static String csvField(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        String cell = "=+-@\t\r".indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        if (cell.contains(",")
                || cell.contains(";")
                || cell.contains("\"")
                || cell.contains("\n")
                || cell.contains("\r")) {
            return "\"" + cell.replace("\"", "\"\"") + "\"";
        }
        return cell;
    }
}
