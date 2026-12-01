package de.halbmann.sam.business.sheets.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serial;
import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A sheet one login marked as a favourite (ADR-0021): a personal bookmark, seen by nobody else.
 * Not audited; deleting the sheet deletes it ({@code ON DELETE CASCADE}).
 */
@Getter
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "user_favorites")
@IdClass(FavoriteEntity.Key.class)
public class FavoriteEntity {

    /** OIDC subject of the login. */
    @Id
    String userId;

    @Id
    UUID sheetId;

    @Column(nullable = false)
    LocalDateTime created;

    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {

        @Serial
        private static final long serialVersionUID = 1L;

        String userId;

        UUID sheetId;
    }
}
