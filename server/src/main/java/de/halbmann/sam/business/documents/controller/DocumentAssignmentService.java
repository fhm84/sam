package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.DocumentAssignment;
import de.halbmann.sam.api.entity.documents.DocumentLinksRequest;
import de.halbmann.sam.api.entity.documents.DocumentsAssignRequest;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Files several uploaded documents, or files that so far belong to the sheet itself, under one sheet
 * in one step: all of them, or none.
 */
@ApplicationScoped
@Transactional
public class DocumentAssignmentService {

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    InstrumentationService instrumentationService;

    public List<Attachment> assign(DocumentsAssignRequest request) {
        validate(request);
        String sheetId = request.getSheetId().toString();
        List<Instrumentation> existing = instrumentationService.getInstrumentations(sheetId);

        // Two scans of the same new part (its pages, say) go to one part
        Map<CreateInstrumentation, UUID> created = new HashMap<>();
        List<Attachment> attachments = new ArrayList<>();
        for (DocumentAssignment assignment : request.getDocuments()) {
            DocumentLinksRequest links = new DocumentLinksRequest();
            links.setSheetId(request.getSheetId());
            links.setSheetLevel(assignment.isSheetLevel());
            links.setAttachmentType(assignment.getAttachmentType());
            if (assignment.getInstrumentationIds() != null) {
                links.getInstrumentationIds().addAll(assignment.getInstrumentationIds());
            }
            if (assignment.getNewInstrumentation() != null) {
                CreateInstrumentation part = normalized(assignment.getNewInstrumentation());
                links.getInstrumentationIds().add(created.computeIfAbsent(part, p -> create(sheetId, p, existing)));
            }
            attachments.addAll(attachmentLinkService.addLinks(assignment.getDocumentId(), links));
            attachmentLinkService.settleSheetLink(assignment.getDocumentId(), links);
        }
        return attachments;
    }

    private static void validate(DocumentsAssignRequest request) {
        if (request == null
                || request.getSheetId() == null
                || request.getDocuments() == null
                || request.getDocuments().isEmpty()) {
            throw new ValidationException("A sheet and at least one document are required");
        }
        for (DocumentAssignment assignment : request.getDocuments()) {
            if (assignment == null || assignment.getDocumentId() == null) {
                throw new ValidationException("Every assignment needs a document");
            }
            boolean toPart = assignment.getInstrumentationIds() != null
                    && !assignment.getInstrumentationIds().isEmpty();
            if (!assignment.isSheetLevel() && !toPart && assignment.getNewInstrumentation() == null) {
                throw new ValidationException(
                        "No target for document " + assignment.getDocumentId() + ": nothing was assigned");
            }
        }
    }

    private static CreateInstrumentation normalized(CreateInstrumentation part) {
        if (part.getInstrumentId() == null || part.getInstrumentId().isBlank()) {
            throw new ValidationException("A new part needs an instrument");
        }
        String label = part.getPartLabel();
        part.setPartLabel(label == null || label.isBlank() ? null : label.trim());
        return part;
    }

    private UUID create(String sheetId, CreateInstrumentation part, List<Instrumentation> existing) {
        boolean repeated = existing.stream()
                .anyMatch(e -> part.getInstrumentId().equals(e.getInstrument().getId())
                        && Objects.equals(part.getPartLabel(), e.getPartLabel())
                        && part.getClef() == e.getClef());
        if (repeated) {
            throw new ConflictException("The sheet already has the part " + part.getInstrumentId()
                    + (part.getPartLabel() == null ? "" : " " + part.getPartLabel()));
        }
        return instrumentationService.addInstrumentation(sheetId, part).getId();
    }
}
