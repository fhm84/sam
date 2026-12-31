package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.sheets.ExportFormat;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.Zips;
import de.halbmann.storage.api.FileSystemWrapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.json.bind.Jsonb;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.zip.ZipOutputStream;

@ApplicationScoped
@Transactional
public class SheetExportService {

    @Inject
    SheetService sheetService;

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
            return text(jsonb.toJson(sheet), safeName + ".json", "application/json");
        }

        if (format == ExportFormat.CSV) {
            return text(buildCsv(List.of(sheet)), safeName + ".csv", "text/csv; charset=UTF-8");
        }

        // Pre-load within transaction so the lambda only needs file I/O
        String metadataJson = jsonb.toJson(sheet);
        List<AttachmentEntity> attachments = collectSheetAttachments(sheetId);
        return new ExportResult(
                Zips.of(zip -> writeSheetToZip(zip, "", metadataJson, attachments)),
                safeName + ".zip",
                "application/zip");
    }

    /** The sheets the caller reads of these in one file, each once; empty when they read none. */
    public Optional<ExportResult> exportSheets(List<UUID> sheetIds, ExportFormat format) {
        List<SheetMusic> sheets = sheetService.getReadableSheetsForCaller(
                sheetIds.stream().distinct().toList());
        if (sheets.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(
                switch (format) {
                    case JSON -> text(jsonb.toJson(sheets), "sheets.json", "application/json");
                    case CSV -> text(buildCsv(sheets), "sheets.csv", "text/csv; charset=UTF-8");
                    case ZIP -> {
                        List<SheetFolder> folders = sheets.stream()
                                .map(sheet -> sheetFolder(FilenameUtils.safeName(sheet.getTitle(), "sheet"), sheet))
                                .toList();
                        yield new ExportResult(
                                Zips.of(zip -> writeFoldersToZip(zip, folders)), "sheets.zip", "application/zip");
                    }
                });
    }

    private static ExportResult text(String content, String filename, String contentType) {
        return new ExportResult(out -> out.write(content.getBytes(StandardCharsets.UTF_8)), filename, contentType);
    }

    // ── ZIP builders ─────────────────────────────────────────────────────────

    /** A sheet's folder in a ZIP of several, loaded: writing it only takes file I/O. */
    public record SheetFolder(String name, String metadataJson, List<AttachmentEntity> attachments) {}

    /** The folder {@code name} for a sheet, with the files the caller reads. Needs the transaction. */
    public SheetFolder sheetFolder(String name, SheetMusic sheet) {
        return new SheetFolder(
                name, jsonb.toJson(sheet), collectSheetAttachments(sheet.getId().toString()));
    }

    /** Writes a folder per sheet, numbering names that repeat. */
    public void writeFoldersToZip(ZipOutputStream zip, List<SheetFolder> folders) throws IOException {
        Set<String> usedNames = new LinkedHashSet<>();
        for (SheetFolder folder : folders) {
            writeSheetToZip(
                    zip,
                    FilenameUtils.uniqueZipName(folder.name(), usedNames) + "/",
                    folder.metadataJson(),
                    folder.attachments());
        }
    }

    private void writeSheetToZip(
            ZipOutputStream zip, String prefix, String metadataJson, List<AttachmentEntity> attachments)
            throws IOException {
        Zips.add(zip, prefix + "sheet.json", metadataJson);
        writeAttachmentsToZip(zip, prefix + "documents/", attachments);
    }

    /** Writes the files into {@code prefix} in the ZIP, numbering names that repeat. */
    public void writeAttachmentsToZip(ZipOutputStream zip, String prefix, List<AttachmentEntity> attachments)
            throws IOException {
        Set<String> usedNames = new LinkedHashSet<>();
        for (AttachmentEntity att : attachments) {
            if (att.getDocument() == null) {
                continue;
            }
            String entryName = prefix + FilenameUtils.uniqueZipName(att.getDisplayName(), usedNames);
            String path = att.getDocument().getPath();
            Zips.add(zip, entryName, () -> filesystem.openForRead(path));
        }
    }

    // ── CSV builder ──────────────────────────────────────────────────────────

    /** One CSV row per sheet, with a header row. */
    public static String buildCsv(List<SheetMusic> sheets) {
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
    public List<AttachmentEntity> collectSheetAttachments(String sheetId) {
        // The sheet's own documents come first in this list, then each part's: loading them
        // separately as well would pack every sheet-level file twice.
        Predicate<UUID> readable = sheetService.readableAttachmentsOf(sheetId);
        return attachmentLinkService.loadAttachmentEntitiesBySheetInstrumentations(sheetId).stream()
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
