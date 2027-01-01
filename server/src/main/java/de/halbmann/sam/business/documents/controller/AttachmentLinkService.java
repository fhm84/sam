package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.documents.*;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.*;

@ApplicationScoped
@Transactional
public class AttachmentLinkService {

    @Inject
    DocumentStore documentStore;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    AttachmentRepository attachmentRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    AttachmentMapper attachmentMapper;

    @Inject
    PdfMetadataEnricher pdfMetadataEnricher;

    /** Whether the ID is an attachment's (rather than a bare document's or nothing's). */
    public boolean isAttachment(UUID id) {
        return attachmentRepository.findByIdOptional(id).isPresent();
    }

    public List<Attachment> loadAttachmentsByInstrumentation(String instrumentationId) {
        if (instrumentationId == null) {
            return List.of();
        }
        InstrumentationEntity instrumentation = instrumentationRepository.findById(UUID.fromString(instrumentationId));
        if (instrumentation != null) {
            return instrumentation.getAttachments().stream()
                    .map(attachmentMapper::toDto)
                    .toList();
        }
        return List.of();
    }

    public DocumentDownload loadAttachmentByInstrumentation(String instrumentationId, String docId) {
        if (instrumentationId == null) {
            return null;
        }
        InstrumentationEntity instrumentation = instrumentationRepository.findById(UUID.fromString(instrumentationId));
        if (instrumentation != null) {
            Optional<UUID> attachmentId = instrumentation.getAttachments().stream()
                    .map(AttachmentEntity::getId)
                    .filter(id -> id.toString().equals(docId))
                    .findFirst();
            DocumentDownload download = documentStore.loadAttachment(
                    attachmentId.map(String::valueOf).orElse(null));
            if (download == null) {
                return null;
            }
            return pdfMetadataEnricher.enrich(download, instrumentation.getSheet(), instrumentation);
        }
        return null;
    }

    public List<Attachment> loadAttachmentsBySheet(String sheetId) {
        if (sheetId == null) {
            return List.of();
        }
        SheetMusicEntity sheetMusic = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheetMusic != null) {
            return sheetMusic.getAttachments().stream()
                    .map(attachmentMapper::toDto)
                    .toList();
        }
        return List.of();
    }

    public DocumentDownload loadAttachmentBySheet(String sheetId, String docId) {
        if (sheetId == null) {
            return null;
        }
        SheetMusicEntity sheetMusic = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheetMusic != null) {
            Optional<UUID> attachmentId = sheetMusic.getAttachments().stream()
                    .map(AttachmentEntity::getId)
                    .filter(id -> id.toString().equals(docId))
                    .findFirst();
            DocumentDownload download = documentStore.loadAttachment(
                    attachmentId.map(String::valueOf).orElse(null));
            if (download == null) {
                return null;
            }
            return pdfMetadataEnricher.enrich(download, sheetMusic, null);
        }
        return null;
    }

    public List<AttachmentEntity> loadAttachmentEntitiesBySheet(String sheetId, AttachmentType type) {
        SheetMusicEntity sheet = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheet == null) {
            return List.of();
        }
        return sheet.getAttachments().stream()
                .filter(a -> type == null || type == a.getType())
                .toList();
    }

    public List<AttachmentEntity> loadAttachmentEntitiesByInstrumentation(
            String instrumentationId, AttachmentType type) {
        InstrumentationEntity instr = instrumentationRepository.findById(UUID.fromString(instrumentationId));
        if (instr == null) {
            return List.of();
        }
        return instr.getAttachments().stream()
                .filter(a -> type == null || type == a.getType())
                .toList();
    }

    public List<AttachmentEntity> loadAttachmentEntitiesBySheetInstrumentations(String sheetId) {
        SheetMusicEntity sheet = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheet == null) {
            return List.of();
        }
        List<AttachmentEntity> result = new ArrayList<>(sheet.getAttachments());
        sheet.getInstrumentations().stream()
                .sorted(InstrumentationEntity.ORDER)
                .flatMap(i -> i.getAttachments().stream())
                .forEach(result::add);
        return result;
    }

    public List<AttachmentEntity> loadAttachmentEntitiesByIds(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return ids.stream()
                .map(id -> attachmentRepository.findByIdOptional(id).orElse(null))
                .filter(Objects::nonNull)
                .toList();
    }

    /**
     * Deletes the attachments (when their sheet or instrumentation goes); their documents stay in the
     * upload pool with one reference less.
     */
    public void unlinkAttachments(Collection<AttachmentEntity> attachments) {
        for (AttachmentEntity attachment : attachments) {
            // Out of the owners' collections first: deleting an attachment a sheet or instrumentation
            // still holds fails at flush (TransientPropertyValueException, a 500 on delete)
            instrumentationRepository.removeAttachment(attachment);
            sheetRepository.removeAttachment(attachment);
            DocumentEntity document = attachment.getDocument();
            attachmentRepository.delete(attachment);
            if (document != null) {
                documentRepository.decrementRefCount(document);
                // Intentionally no deleteIfUnlinked: document stays in the uploads pool
            }
        }
    }

    /**
     * Deletes the attachment only if it belongs to the instrumentation, or to the sheet or one of
     * its instrumentations, in the URL; any other attachment, a collection item's for one, answers
     * 404 and stays.
     */
    public void deleteAttachmentOf(String sheetId, String instrumentationId, String attachmentId) {
        List<AttachmentEntity> owned = instrumentationId != null
                ? loadAttachmentEntitiesByInstrumentation(instrumentationId, null)
                : loadAttachmentEntitiesBySheetInstrumentations(sheetId);
        UUID id = UUID.fromString(attachmentId);
        if (owned.stream().noneMatch(attachment -> id.equals(attachment.getId()))) {
            throw new EntityNotFoundException("Attachment", id);
        }
        deleteAttachment(attachmentId);
    }

    public void deleteAttachment(String attachmentId) {
        AttachmentEntity attachment = attachmentRepository.require(attachmentId);

        instrumentationRepository.removeAttachment(attachment);
        sheetRepository.removeAttachment(attachment);

        DocumentEntity document = attachment.getDocument();
        attachmentRepository.delete(attachment);

        if (document != null) {
            documentRepository.decrementRefCount(document);
            documentStore.deleteIfUnlinked(document);
        }
    }

    public void linkAttachmentToSheet(String attachmentId, String sheetId) {
        AttachmentEntity attachment = attachmentRepository.findById(UUID.fromString(attachmentId));
        SheetMusicEntity sheet = sheetRepository.findById(UUID.fromString(sheetId));
        if (sheet != null && attachment != null) {
            sheet.getAttachments().add(attachment);
            sheetRepository.persist(sheet);
        }
    }

    public void linkAttachmentToInstrumentation(String attachmentId, String instrumentationId) {
        AttachmentEntity attachment = attachmentRepository.findById(UUID.fromString(attachmentId));
        InstrumentationEntity instrumentation = instrumentationRepository.findById(UUID.fromString(instrumentationId));
        if (instrumentation != null && attachment != null) {
            instrumentation.getAttachments().add(attachment);
            instrumentationRepository.persist(instrumentation);
        }
    }

    /**
     * Moves an attachment to the target, or links a document that isn't one yet; refused as a
     * conflict when the target has the document already. Without a target,
     * an attachment's link goes and its document returns to the uploads (unless it is linked
     * elsewhere, too): then there is no attachment to return, {@code null}.
     */
    public Attachment linkDocument(UUID docIdentifier, DocumentLinkRequest documentLink) {
        boolean hasTarget = documentLink.getInstrumentationId() != null || documentLink.getSheetId() != null;
        Optional<AttachmentEntity> existingAttachment = attachmentRepository.findByIdOptional(docIdentifier);
        if (existingAttachment.isPresent()) {
            AttachmentEntity attachment = existingAttachment.get();
            if (!hasTarget) {
                returnToUploads(attachment);
                return null;
            }
            requireNotThereYet(attachment, documentLink);

            instrumentationRepository.removeAttachment(attachment);
            sheetRepository.removeAttachment(attachment);

            if (documentLink.getAttachmentType() != null) {
                attachment.setType(documentLink.getAttachmentType());
            }

            linkToTarget(attachment, documentLink);
            attachmentRepository.persistAndFlush(attachment);
            return attachmentMapper.toDto(attachment);
        }

        DocumentEntity document = documentRepository.require(docIdentifier);
        if (!hasTarget) {
            throw new ValidationException("A document needs a sheet or an instrumentation to be linked to");
        }
        if (documentLink.getAttachmentType() != AttachmentType.EXTERNAL_LINK) {
            requireNotAmong(attachmentsOfTarget(documentLink), document);
        }

        AttachmentEntity attachment = new AttachmentEntity();
        attachment.setType(Optional.ofNullable(documentLink.getAttachmentType()).orElse(AttachmentType.UNSPECIFIED));
        attachment.setDisplayName(document.getFilename());

        if (documentLink.getAttachmentType() != AttachmentType.EXTERNAL_LINK) {
            attachment.setDocument(document);
            documentRepository.incrementRefCount(document);
        }

        linkToTarget(attachment, documentLink);
        attachmentRepository.persistAndFlush(attachment);
        return attachmentMapper.toDto(attachment);
    }

    /**
     * Links the document (or the attachment's document) to the sheet and/or its instrumentations
     * given, as new attachments; moves nothing and skips places that already have the document.
     * The instrumentations must belong to the sheet.
     */
    public List<Attachment> addLinks(UUID docIdentifier, DocumentLinksRequest request) {
        Optional<AttachmentEntity> source = attachmentRepository.findByIdOptional(docIdentifier);
        DocumentEntity document =
                source.map(AttachmentEntity::getDocument).orElseGet(() -> documentRepository.require(docIdentifier));
        if (document == null) {
            throw new ValidationException("Attachment " + docIdentifier + " has no document to link elsewhere");
        }
        String displayName = source.map(AttachmentEntity::getDisplayName).orElse(document.getFilename());
        AttachmentType type = Optional.ofNullable(request.getAttachmentType())
                .or(() -> source.map(AttachmentEntity::getType))
                .orElse(AttachmentType.UNSPECIFIED);

        SheetMusicEntity sheet = sheetRepository.require(request.getSheetId());
        List<InstrumentationEntity> instrumentations = new ArrayList<>();
        for (UUID id : new LinkedHashSet<>(
                Optional.ofNullable(request.getInstrumentationIds()).orElse(List.of()))) {
            if (id == null) {
                throw new ValidationException("An instrumentation to link to has no ID");
            }
            InstrumentationEntity instrumentation = instrumentationRepository.require(id);
            if (!sheet.getId().equals(instrumentation.getSheet().getId())) {
                throw new EntityNotFoundException("Instrumentation", id);
            }
            instrumentations.add(instrumentation);
        }

        List<Attachment> created = new ArrayList<>();
        if (request.isSheetLevel() && !hasDocument(sheet.getAttachments(), document)) {
            AttachmentEntity attachment = newAttachment(document, displayName, type);
            sheet.getAttachments().add(attachment);
            created.add(attachmentMapper.toDto(attachment));
        }
        for (InstrumentationEntity instrumentation : instrumentations) {
            if (!hasDocument(instrumentation.getAttachments(), document)) {
                AttachmentEntity attachment = newAttachment(document, displayName, type);
                instrumentation.getAttachments().add(attachment);
                created.add(attachmentMapper.toDto(attachment));
            }
        }
        return created;
    }

    /**
     * Completes {@link #addLinks} for one of the sheet's own attachments, a scan waiting for its part:
     * its link to the sheet goes, unless the sheet is one of the targets, too; then it gets the type.
     * Does nothing for a document's ID or an attachment that is elsewhere.
     */
    public void settleSheetLink(UUID attachmentId, DocumentLinksRequest request) {
        sheetRepository.require(request.getSheetId()).getAttachments().stream()
                .filter(attachment -> attachment.getId().equals(attachmentId))
                .findFirst()
                .ifPresent(attachment -> {
                    if (!request.isSheetLevel()) {
                        unlinkAttachments(List.of(attachment));
                    } else if (request.getAttachmentType() != null) {
                        attachment.setType(request.getAttachmentType());
                    }
                });
    }

    private static boolean hasDocument(Collection<AttachmentEntity> attachments, DocumentEntity document) {
        return attachments.stream()
                .anyMatch(a -> a.getDocument() != null
                        && document.getId().equals(a.getDocument().getId()));
    }

    /** Another attachment of the same document, for an owner of its own. */
    public AttachmentEntity copyAttachment(AttachmentEntity original) {
        return newAttachment(original.getDocument(), original.getDisplayName(), original.getType());
    }

    private AttachmentEntity newAttachment(DocumentEntity document, String displayName, AttachmentType type) {
        AttachmentEntity attachment = new AttachmentEntity();
        attachment.setDocument(document);
        attachment.setDisplayName(displayName);
        attachment.setType(type);
        attachmentRepository.persist(attachment);
        documentRepository.incrementRefCount(document);
        return attachment;
    }

    private void returnToUploads(AttachmentEntity attachment) {
        if (attachment.getDocument() == null) {
            throw new ValidationException("Attachment " + attachment.getId() + " has no document to return to uploads");
        }
        // A collection item's attachment isn't moved here
        if (instrumentationRepository.findByAttachment(attachment.getId()).isEmpty()
                && sheetRepository.findByAttachment(attachment.getId()).isEmpty()) {
            throw new EntityNotFoundException("Attachment", attachment.getId());
        }
        unlinkAttachments(List.of(attachment));
    }

    private void requireNotThereYet(AttachmentEntity attachment, DocumentLinkRequest request) {
        Collection<AttachmentEntity> there = attachmentsOfTarget(request);
        boolean staysThere = there.stream().anyMatch(a -> a.getId().equals(attachment.getId()));
        if (!staysThere && attachment.getDocument() != null) {
            requireNotAmong(there, attachment.getDocument());
        }
    }

    private Collection<AttachmentEntity> attachmentsOfTarget(DocumentLinkRequest request) {
        return request.getInstrumentationId() != null
                ? instrumentationRepository
                        .require(request.getInstrumentationId())
                        .getAttachments()
                : sheetRepository.require(request.getSheetId()).getAttachments();
    }

    /** Linking a document to a place that has it already would list the same file there twice. */
    public static void requireNotAmong(Collection<AttachmentEntity> attachments, DocumentEntity document) {
        attachments.stream()
                .filter(a -> a.getDocument() != null
                        && document.getId().equals(a.getDocument().getId()))
                .findFirst()
                .ifPresent(a -> {
                    throw new ConflictException("The target already has the document '" + a.getDisplayName() + "'");
                });
    }

    private void linkToTarget(AttachmentEntity attachment, DocumentLinkRequest request) {
        if (request.getInstrumentationId() != null) {
            InstrumentationEntity instrumentation = instrumentationRepository.require(request.getInstrumentationId());
            instrumentation.getAttachments().add(attachment);
            instrumentationRepository.persist(instrumentation);
        } else {
            SheetMusicEntity sheet = sheetRepository.require(request.getSheetId());
            sheet.getAttachments().add(attachment);
            sheetRepository.persist(sheet);
        }
    }
}
