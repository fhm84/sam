package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.business.sheets.entity.FavoriteEntity;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.hibernate.query.NativeQuery;

/** Each login's favourite sheets (ADR-0021). */
@ApplicationScoped
public class FavoriteRepository implements PanacheRepositoryBase<FavoriteEntity, FavoriteEntity.Key> {

    /**
     * Marks the sheet as the user's favourite; a no-op when it already is, also for two requests at
     * once. The query names the one table it writes: without that, Hibernate treats a native update as
     * touching every table and empties the whole second-level cache.
     */
    public void add(final String userId, final UUID sheetId) {
        getEntityManager()
                .createNativeQuery("INSERT INTO user_favorites (userId, sheetId, created) VALUES (:userId, :sheetId,"
                        + " :created) ON CONFLICT DO NOTHING")
                .unwrap(NativeQuery.class)
                .addSynchronizedEntityClass(FavoriteEntity.class)
                .setParameter("userId", userId)
                .setParameter("sheetId", sheetId)
                .setParameter("created", LocalDateTime.now(ZoneOffset.UTC))
                .executeUpdate();
    }

    public void remove(final String userId, final UUID sheetId) {
        delete("userId = ?1 and sheetId = ?2", userId, sheetId);
    }

    /** Which of the given sheets are the user's favourites. */
    public Set<UUID> favoriteIds(final String userId, final Collection<UUID> sheetIds) {
        if (sheetIds.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(getEntityManager()
                .createQuery(
                        "SELECT f.sheetId FROM FavoriteEntity f WHERE f.userId = :userId AND f.sheetId IN :sheetIds",
                        UUID.class)
                .setParameter("userId", userId)
                .setParameter("sheetIds", sheetIds)
                .getResultList());
    }

    /** A favourite sheet with its title. */
    public record FavoriteSheet(UUID sheetId, String title) {}

    /** All the user's favourites with their sheets' titles, by title. */
    public List<FavoriteSheet> findWithTitles(final String userId) {
        return getEntityManager()
                .createQuery(
                        "SELECT s.id, s.title FROM FavoriteEntity f, SheetMusicEntity s"
                                + " WHERE s.id = f.sheetId AND f.userId = :userId ORDER BY lower(s.title), s.id",
                        Object[].class)
                .setParameter("userId", userId)
                .getResultList()
                .stream()
                .map(row -> new FavoriteSheet((UUID) row[0], (String) row[1]))
                .toList();
    }

    /** Deletes every favourite of these logins; returns how many. */
    public long deleteAllOf(final Collection<String> userIds) {
        return userIds.isEmpty() ? 0 : delete("userId in :userIds", Map.of("userIds", userIds));
    }
}
