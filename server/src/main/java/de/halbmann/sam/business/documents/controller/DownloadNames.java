package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.apache.tika.mime.MimeTypeException;
import org.apache.tika.mime.MimeTypes;

/**
 * The file name a stored document is downloaded under, so a musician gets "1000 Träume weit –
 * Tenorhorn 1 in B.pdf" instead of the scanner's "scan0001.pdf". Used for single downloads, share
 * links and the entries of ZIP bundles alike.
 *
 * <ul>
 *   <li>Part of an instrumentation: {@code <title> – <instrument>}, plus {@code (<type>)} when it is
 *       not a part (e.g. an audio file for that instrument).
 *   <li>Document of the sheet itself: {@code <title> – <type>} ("Partitur", "Titelblatt"), just the
 *       title when the type is unspecified.
 *   <li>Not attached anywhere (upload inbox): the original file name.
 * </ul>
 *
 * The extension comes from the original file name, else from the MIME type. Umlauts and spaces stay;
 * only characters file systems reject are replaced. Type labels follow the requested language
 * (German or English, as in the UI).
 */
@ApplicationScoped
public class DownloadNames {

    static final String SEPARATOR = " – ";

    private static final int MAX_BASE_LENGTH = 150;

    private static final MimeTypes MIME_TYPES = MimeTypes.getDefaultMimeTypes();

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    AttachmentRepository attachmentRepository;

    @Inject
    SheetCollectionRepository collectionRepository;

    /**
     * The download name of the attachment a path names; {@code fallback} when the identifier is a
     * document that isn't attached (the upload inbox) or no ID at all.
     */
    public String forAttachmentId(String identifier, String fallback, Locale locale) {
        try {
            return attachmentRepository
                    .findByIdOptional(UUID.fromString(identifier))
                    .map(attachment -> forAttachment(attachment, locale))
                    .orElse(fallback);
        } catch (IllegalArgumentException notAnId) {
            return fallback;
        }
    }

    /** A bundle of the sheet's documents, of one type if given: see {@link #forBundle}. */
    public String forSheetBundle(UUID sheetId, AttachmentType type, Locale locale) {
        return sheetRepository
                .findByIdOptional(sheetId)
                .map(sheet -> forBundle(sheet, null, type, locale))
                .orElse("sheet-" + sheetId);
    }

    /** A bundle of one part's documents: see {@link #forBundle}. */
    public String forPartBundle(UUID instrumentationId, Locale locale) {
        return instrumentationRepository
                .findByIdOptional(instrumentationId)
                .filter(part -> part.getSheet() != null)
                .map(part -> forBundle(part.getSheet(), part, null, locale))
                .orElse("instrumentation-" + instrumentationId);
    }

    /** A bundle of a collection's parts: the collection's name. */
    public String forCollectionBundle(UUID collectionId) {
        return collectionRepository
                .findByIdOptional(collectionId)
                .map(collection -> safe(collection.getName(), "collection"))
                .orElse("collection");
    }

    /** The download name of an attachment, wherever it is linked; the file name if nowhere. */
    public String forAttachment(AttachmentEntity attachment, Locale locale) {
        Optional<InstrumentationEntity> instrumentation =
                instrumentationRepository.findByAttachment(attachment.getId());
        if (instrumentation.isPresent() && instrumentation.get().getSheet() != null) {
            return forInstrumentation(instrumentation.get().getSheet(), instrumentation.get(), attachment, locale);
        }
        Optional<SheetMusicEntity> sheet = sheetRepository.findByAttachment(attachment.getId());
        if (sheet.isPresent()) {
            return forSheet(sheet.get(), attachment, locale);
        }
        DocumentEntity document = attachment.getDocument();
        return safe(document != null ? document.getFilename() : attachment.getDisplayName(), "download");
    }

    /** An attachment of one of the sheet's instrumentations (a part). */
    public String forInstrumentation(
            SheetMusicEntity sheet, InstrumentationEntity instrumentation, AttachmentEntity attachment, Locale locale) {
        String base = sheet.getTitle() + SEPARATOR + instrumentLabel(instrumentation);
        AttachmentType type = attachment.getType();
        if (type != null && type != AttachmentType.PART && type != AttachmentType.UNSPECIFIED) {
            base += " (" + AttachmentTypeLabels.label(type, locale) + ")";
        }
        return withExtension(base, attachment.getDocument());
    }

    /** An attachment of the sheet itself (score, cover, audio, …). */
    public String forSheet(SheetMusicEntity sheet, AttachmentEntity attachment, Locale locale) {
        AttachmentType type = attachment.getType();
        String base = type == null || type == AttachmentType.UNSPECIFIED
                ? sheet.getTitle()
                : sheet.getTitle() + SEPARATOR + AttachmentTypeLabels.label(type, locale);
        return withExtension(base, attachment.getDocument());
    }

    /**
     * The name of a bundle (ZIP or merged PDF) without its extension: the title, plus the instrument
     * when it holds one instrumentation, else the type when it is limited to one.
     */
    public String forBundle(
            SheetMusicEntity sheet, InstrumentationEntity instrumentation, AttachmentType type, Locale locale) {
        String base = sheet.getTitle();
        if (instrumentation != null) {
            base += SEPARATOR + instrumentLabel(instrumentation);
        } else if (type != null) {
            base += SEPARATOR + AttachmentTypeLabels.label(type, locale);
        }
        return safe(base, "download");
    }

    /**
     * The instrumentation as the UI shows it: display name (else name), the transposition in
     * brackets, then the part label, e.g. "Bariton (C) 1." — so "Bariton (C)" and "Bariton (Bb)" parts
     * don't end up with the same name.
     */
    public static String instrumentLabel(InstrumentationEntity instrumentation) {
        String label = instrumentLabel(instrumentation.getInstrument());
        String part = instrumentation.getPartLabel();
        return part != null && !part.isBlank() ? label + " " + part : label;
    }

    /** The instrument as the UI shows it: display name (else name), the transposition in brackets. */
    public static String instrumentLabel(InstrumentEntity instrument) {
        String label = Optional.ofNullable(instrument.getDisplayName())
                .filter(n -> !n.isBlank())
                .orElse(instrument.getName());
        return instrument.getTransposition() != null ? label + " (" + instrument.getTransposition() + ")" : label;
    }

    /**
     * The language for type labels: the first of the request's languages SAM speaks, else English
     * (as the UI falls back to).
     */
    public static Locale locale(List<Locale> acceptable) {
        if (acceptable != null) {
            for (Locale l : acceptable) {
                if (Locale.GERMAN.getLanguage().equals(l.getLanguage())) {
                    return Locale.GERMAN;
                }
                if (Locale.ENGLISH.getLanguage().equals(l.getLanguage())) {
                    return Locale.ENGLISH;
                }
            }
        }
        return Locale.ENGLISH;
    }

    static String withExtension(String base, DocumentEntity document) {
        String safeBase = safe(base, "download");
        if (safeBase.length() > MAX_BASE_LENGTH) {
            safeBase = safeBase.substring(0, MAX_BASE_LENGTH).strip();
        }
        String extension = document != null ? extension(document.getFilename(), document.getMimeType()) : "";
        return extension.isEmpty() ? safeBase : safeBase + "." + extension;
    }

    static String extension(String filename, String mimeType) {
        if (filename != null) {
            int dot = filename.lastIndexOf('.');
            if (dot > 0 && dot < filename.length() - 1 && filename.length() - dot <= 6) {
                return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
            }
        }
        if (mimeType != null && !mimeType.isBlank()) {
            try {
                String ext = MIME_TYPES.forName(mimeType).getExtension();
                if (ext != null && ext.length() > 1) {
                    return ext.substring(1);
                }
            } catch (MimeTypeException e) {
                // Unknown MIME type: no extension
                return "";
            }
        }
        return "";
    }

    static String safe(String name, String fallback) {
        return FilenameUtils.safeName(name, fallback);
    }

    /** Attachment type labels as the UI shows them ({@code uploads.attachmentTypes} in the i18n files). */
    static final class AttachmentTypeLabels {

        private static final Map<AttachmentType, String> DE = new EnumMap<>(AttachmentType.class);
        private static final Map<AttachmentType, String> EN = new EnumMap<>(AttachmentType.class);

        static {
            put(AttachmentType.FULL_SCORE, "Partitur", "Full Score");
            put(AttachmentType.PART, "Stimme", "Part");
            put(AttachmentType.COVER, "Titelblatt", "Cover");
            put(AttachmentType.LYRICS, "Liedtext", "Lyrics");
            put(AttachmentType.MIDI, "MIDI", "MIDI");
            put(AttachmentType.AUDIO, "Audio", "Audio");
            put(AttachmentType.ANNOTATIONS, "Anmerkungen", "Annotations");
            put(AttachmentType.IMAGE, "Bild", "Image");
            put(AttachmentType.ANALYSIS, "Analyse", "Analysis");
            put(AttachmentType.TRANSCRIPTION, "Transkription", "Transcription");
            put(AttachmentType.EXTERNAL_LINK, "Externer Link", "External Link");
            put(AttachmentType.MUSIC_XML, "MusicXML", "MusicXML");
            put(AttachmentType.PROGRAM_NOTE, "Programmnotiz", "Programme Note");
            put(AttachmentType.OTHER, "Sonstiges", "Other");
            put(AttachmentType.UNSPECIFIED, "Nicht angegeben", "Unspecified");
        }

        private AttachmentTypeLabels() {}

        private static void put(AttachmentType type, String de, String en) {
            DE.put(type, de);
            EN.put(type, en);
        }

        static String label(AttachmentType type, Locale locale) {
            return (Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? DE : EN).get(type);
        }

        static Map<AttachmentType, String> labels(Locale locale) {
            return Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? DE : EN;
        }
    }
}
