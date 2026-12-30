package de.halbmann.sam.business.sheets.entity;

import de.halbmann.sam.api.entity.sheets.DifficultyLevel;
import de.halbmann.sam.api.entity.sheets.GemaReportable;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.RightsStatus;
import de.halbmann.sam.api.entity.sheets.Style;
import de.halbmann.sam.api.entity.sheets.Tonality;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.shared.entity.AbstractEntity;
import de.halbmann.sam.business.sheets.controller.FingerprintFactory;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

/**
 * Represents a piece of music.
 */
@Getter
@Setter
@Entity
@Audited
@Table(name = "sheets", uniqueConstraints = @UniqueConstraint(columnNames = {"fingerprint"}))
@SqlResultSetMapping(
        name = "SheetWithMetrics",
        entities = @EntityResult(entityClass = SheetMusicEntity.class),
        columns = {
            @ColumnResult(name = "fts_rank", type = Double.class),
            @ColumnResult(name = "title_similarity", type = Double.class),
            @ColumnResult(name = "composer_similarity", type = Double.class),
            @ColumnResult(name = "phonetic_match", type = Boolean.class),
            @ColumnResult(name = "final_rank", type = Double.class)
        })
public class SheetMusicEntity extends AbstractEntity {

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
    @ManyToOne(cascade = {CascadeType.DETACH, CascadeType.MERGE, CascadeType.PERSIST, CascadeType.REFRESH})
    PersonEntity composer;

    /**
     * The composer's name as a trigger keeps it on this row (V1.0.1), for sorting and filtering without
     * a join. Read by queries only: here it can be behind {@link #composer}; use {@link #composerName()}.
     */
    @NotAudited
    @Setter(AccessLevel.NONE)
    @Getter(AccessLevel.NONE)
    @Column(name = "composer_name", columnDefinition = "text", insertable = false, updatable = false)
    String composerName;

    /**
     * The arranger of the music sheet.
     */
    @ManyToOne(cascade = {CascadeType.DETACH, CascadeType.MERGE, CascadeType.PERSIST, CascadeType.REFRESH})
    PersonEntity arranger;

    /**
     * Optional (e.g., original band or composer)
     */
    String originalBy;

    /**
     * Primary musical genre of this sheet music.
     */
    @Enumerated(EnumType.STRING)
    @Column(length = 32)
    private Genre genre;

    /**
     * Stylistic classification of this sheet music.
     */
    @Enumerated(EnumType.STRING)
    @Column(length = 32)
    private Style style;

    /**
     * Difficulty Level.
     * Automatically mapped to grade (int) via {@link DifficultyLevelConverter}
     */
    DifficultyLevel difficultyLevel;

    /**
     * automatically mapped via {@link DurationAttributeConverter}
     */
    Duration duration;

    /**
     * Tempo in beats per minute.
     */
    Integer tempo;

    /**
     * Musical key of the piece.
     */
    @Enumerated(EnumType.STRING)
    @Column(length = 24)
    private Tonality tonality;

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
    @Enumerated(EnumType.STRING)
    @Column(length = 32)
    private RightsStatus rightsStatus;

    /**
     * Whether the piece is subject to GEMA reporting when performed.
     */
    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private GemaReportable gemaReportable;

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
    @Column(columnDefinition = "text")
    String additionalNotes;

    /**
     * Where the piece came from (free text, e.g. "Musikverlag Tirol" or "donated by Hans M.").
     */
    String source;

    @ElementCollection
    @CollectionTable(name = "sheet_music_tags")
    @Column(name = "tag")
    private Set<String> tags = new HashSet<>();

    /**
     * Individual instrument parts.
     */
    @OneToMany(cascade = CascadeType.ALL, mappedBy = "sheet", orphanRemoval = true)
    List<InstrumentationEntity> instrumentations = new ArrayList<>();

    /**
     * Metadata of the sheet music files (including location, mime-type, fileSize, ...)
     */
    @OneToMany(fetch = FetchType.LAZY)
    Set<AttachmentEntity> attachments;

    /**
     * Stands for title, publisher, composer and arranger. Whoever changes one of them, or a credited
     * person's name, calls {@link #refreshFingerprint()}.
     */
    @Embedded
    FingerprintEntity fingerprint;

    /** The composer's name; {@code null} without a composer. */
    public String composerName() {
        return composer != null ? composer.getName() : null;
    }

    /** The arranger's name; {@code null} without an arranger. */
    public String arrangerName() {
        return arranger != null ? arranger.getName() : null;
    }

    /** Whether title, publisher, composer or arranger no longer fit the fingerprint. */
    public boolean isFingerprintOutdated() {
        return !FingerprintFactory.forSheet(this).getHashValue().equals(fingerprint.getHashValue());
    }

    /** Fails on the next flush when another sheet has the fingerprint: check that first. */
    @PrePersist
    public void refreshFingerprint() {
        this.fingerprint = FingerprintFactory.forSheet(this);
    }
}
