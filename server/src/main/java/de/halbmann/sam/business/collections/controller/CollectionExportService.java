package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.sheets.ExportFormat;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService.TextItemAttachment;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.controller.Zips;
import de.halbmann.sam.business.sheets.controller.SheetExportService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.storage.api.FileSystemWrapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.json.bind.Jsonb;
import jakarta.transaction.Transactional;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Exports a collection as JSON, CSV or a ZIP with a folder per piece; the pieces are written as
 * {@link SheetExportService} writes a single sheet.
 */
@ApplicationScoped
@Transactional
public class CollectionExportService {

    @Inject
    SheetCollectionService sheetCollectionService;

    @Inject
    SheetService sheetService;

    @Inject
    SheetExportService sheetExportService;

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    Jsonb jsonb;

    public ExportResult export(
            String collectionId, ExportFormat format, boolean includeTextItems, boolean includeTextAttachments) {
        SheetCollection collection = sheetCollectionService.load(collectionId);
        // A collection the caller sees can hold sheets they don't read (a private draft with
        // unreleased sheets): those stay out of the export. All sheets in one go, not one by one.
        Map<UUID, SheetMusic> sheets = sheetService
                .getReadableSheetsForCaller(collection.getItems().stream()
                        .filter(item -> item.getType() == CollectionItemType.SHEET)
                        .map(CollectionItem::getSheetId)
                        // Opener and encore: a piece may be in it twice
                        .distinct()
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
            String csv = SheetExportService.buildCsv(collection.getItems().stream()
                    .filter(i -> i.getType() == CollectionItemType.SHEET)
                    .map(cs -> sheets.get(cs.getSheetId()))
                    .toList());
            return new ExportResult(
                    out -> out.write(csv.getBytes(StandardCharsets.UTF_8)),
                    safeName + ".csv",
                    "text/csv; charset=UTF-8");
        }

        List<TextItemAttachment> textAttachments =
                includeTextAttachments ? sheetCollectionService.getTextItemAttachments(collectionId) : List.of();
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
        copy.setVenue(collection.getVenue());
        copy.setStartTime(collection.getStartTime());
        copy.setChangeover(collection.getChangeover());
        copy.setItems(collection.getItems().stream()
                .filter(i -> i.getType() == CollectionItemType.SHEET)
                .toList());
        return copy;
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
                    sheetExportService.collectSheetAttachments(cs.getSheetId().toString());
            exports.add(new SheetExport(folder, jsonb.toJson(sheet), attachments));
            index++;
        }

        return Zips.of(zip -> {
            Zips.add(zip, "collection.json", collectionJson);

            Set<String> usedFolders = new LinkedHashSet<>();
            for (SheetExport se : exports) {
                String folder = FilenameUtils.uniqueZipName(se.folder(), usedFolders) + "/";
                Zips.add(zip, folder + "sheet.json", se.metadataJson());
                sheetExportService.writeAttachmentsToZip(zip, folder + "documents/", se.attachments());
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
                    String path = ta.attachment().getDocument().getPath();
                    Zips.add(zip, entryName, () -> filesystem.openForRead(path));
                }
            }
        });
    }
}
