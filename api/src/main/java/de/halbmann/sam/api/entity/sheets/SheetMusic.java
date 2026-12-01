package de.halbmann.sam.api.entity.sheets;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.persons.Person;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import java.util.*;
import lombok.*;

/**
 * Represents a piece of music.
 */
@Data
@EqualsAndHashCode
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PROTECTED)
public class SheetMusic {

    /**
     * Unique identifier of the music sheet/piece.
     */
    UUID id;

    /**
     * The title of the music sheet/piece.
     */
    @NotBlank
    String title;

    /**
     * (Optional) Subtitle of the piece.
     */
    String subtitle;

    /**
     * The publisher of the music sheet.
     */
    String publisher;

    /**
     * Interested Party Information (IPI)-Number of the publisher.
     */
    String publisherIpi;

    /**
     * The composer of the music sheet.
     */
    @Valid
    Person composer;

    /**
     * The arranger of the music sheet.
     */
    @Valid
    Person arranger;

    /**
     * Optional (e.g., original band or composer)
     */
    String originalBy;

    /**
     * The primary musical genre of this sheet music.
     *
     * <p>
     * The genre represents the dominant musical form or category of the work
     * (e.g. march, suite, overture). Exactly one genre MUST be assigned.
     * </p>
     *
     * <p>
     * The genre is used for:
     * <ul>
     *   <li>primary classification</li>
     *   <li>filtering and search</li>
     *   <li>domain validation rules</li>
     * </ul>
     *
     * <p>
     * Stylistic characteristics MUST be expressed using {@link Style}, and
     * situational aspects MUST be expressed using tags.
     * </p>
     */
    Genre genre;

    /**
     * The stylistic classification of this sheet music.
     *
     * <p>
     * The style describes the musical language or aesthetic of the work and
     * complements the {@link #genre}. This field is optional.
     * </p>
     *
     * <p>
     * Examples:
     * <ul>
     *   <li>A traditional march &rarr; {@code Style.TRADITIONAL}</li>
     *   <li>A contemporary concert work &rarr; {@code Style.CONTEMPORARY}</li>
     *   <li>A jazz-influenced suite &rarr; {@code Style.SWING}</li>
     * </ul>
     *
     * <p>
     * Styles are subject to domain validation rules and may be restricted or
     * considered unusual for certain genres.
     * </p>
     */
    Style style;

    /**
     * Level (Beginner, Intermediate, Advanced).
     */
    @JsonbTypeAdapter(DifficultyJsonbAdapter.class)
    DifficultyLevel difficultyLevel;

    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration duration;

    /**
     * Tempo in beats per minute.
     */
    Integer tempo;

    /**
     * Musical key of the piece.
     */
    Tonality tonality;

    /**
     * Whether the sheet is one of the caller's own favourites (personal, ADR-0021); read-only,
     * set with {@code POST/DELETE /sheets/{id}/favorite}.
     */
    boolean favorite;

    /**
     * Year of composition.
     */
    Integer yearOfComposition;

    /**
     * Edition name.
     */
    String edition;

    /**
     * Copyright information.
     */
    String copyright;

    /**
     * Legal status with respect to archiving, digitization, and distribution.
     */
    RightsStatus rightsStatus;

    /**
     * Whether the piece is subject to GEMA reporting when performed.
     */
    GemaReportable gemaReportable;

    /**
     * Publisher holding the arrangement rights (distinct from the original work's publisher).
     */
    String arrangementPublisher;

    /**
     * Year until which the arrangement rights are held (e.g. a rental/hire term).
     */
    Integer arrangementRightsUntil;

    /**
     * Rating for the piece/music sheet.
     */
    Integer rating;

    /**
     * International Standard Musical Work Code
     */
    String iswc;

    /**
     * Identification number of GEMA (GEMA-Werk Nr.)
     */
    String gemaWorkNumber;

    /**
     * Additional notes.
     */
    String additionalNotes;

    /**
     * Where the piece came from (free text, e.g. "Musikverlag Tirol" or "donated by Hans M.").
     */
    String source;

    Set<String> tags = new HashSet<>();

    /**
     * Individual instrument parts for a piece of sheet music.
     */
    List<@Valid Instrumentation> instrumentations = new ArrayList<>();

    /**
     * Metadata of the sheet music files (including location, mime-type, fileSize, ...)
     */
    Set<Attachment> attachments;
}
