package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.sheets.boundary.FavoriteRepository;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.core.exception.EntityNotFoundException;
import de.halbmann.sam.core.exception.ValidationException;
import de.halbmann.sam.security.CurrentUserService;
import de.halbmann.sam.security.SheetAccessPolicy;
import io.quarkus.arc.Arc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;

/**
 * The caller's favourite sheets (ADR-0021): personal bookmarks every login keeps for themselves.
 * Whether the caller may read the sheet is checked by the caller of {@link #add}.
 */
@ApplicationScoped
@Transactional
public class FavoriteService {

    @Inject
    FavoriteRepository favoriteRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    CurrentUserService currentUserService;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    /** {@code V1.1.15__PersonalFavorites.sql}. */
    private static final String SHEET_FOREIGN_KEY = "fk_user_favorites_sheet";

    public void add(final String sheetId) {
        String userId = requireUser();
        UUID id = UUID.fromString(sheetId);
        if (sheetRepository.findByIdOptional(id).isEmpty()) {
            throw new EntityNotFoundException("SheetMusic", sheetId);
        }
        try {
            favoriteRepository.add(userId, id);
        } catch (ConstraintViolationException e) {
            // Deleted between the check and the insert
            if (SHEET_FOREIGN_KEY.equalsIgnoreCase(e.getConstraintName())) {
                throw new EntityNotFoundException("SheetMusic", sheetId, e);
            }
            throw e;
        }
    }

    /**
     * Idempotent: also for a sheet that doesn't exist (any more) or that the caller can't read, so a
     * sheet deleted meanwhile doesn't get its star back, and the answer says nothing about the sheet.
     */
    public void remove(final String sheetId) {
        favoriteRepository.remove(requireUser(), UUID.fromString(sheetId));
    }

    /** The user's favourites the caller may read, by title, and how many more name sheets they can't. */
    public Own own(final String userId) {
        List<FavoriteRepository.FavoriteSheet> all = favoriteRepository.findWithTitles(userId);
        SheetReader reader = sheetAccessPolicy.reader();
        if (reader.wholeArchive()) {
            return new Own(all, 0);
        }
        Set<UUID> readable = sheetRepository.readableIds(
                all.stream().map(FavoriteRepository.FavoriteSheet::sheetId).toList(), reader);
        List<FavoriteRepository.FavoriteSheet> listed = all.stream()
                .filter(favorite -> readable.contains(favorite.sheetId()))
                .toList();
        return new Own(listed, all.size() - listed.size());
    }

    /** The caller's own favourites: those they may read, and the number of the others. */
    public record Own(List<FavoriteRepository.FavoriteSheet> readable, int hidden) {}

    /** The list filter for {@code favorite} ({@code null}: no filter). */
    public SheetRepository.FavoriteFilter filter(final Boolean favorite) {
        return favorite == null ? null : new SheetRepository.FavoriteFilter(callerOrNull(), favorite);
    }

    /** Sets {@code favorite} on each sheet that is one of the caller's favourites. */
    public void mark(final Collection<? extends SheetMusic> sheets) {
        String userId = callerOrNull();
        if (userId == null || sheets.isEmpty()) {
            return;
        }
        Set<UUID> favorites = favoriteRepository.favoriteIds(
                userId, sheets.stream().map(SheetMusic::getId).toList());
        sheets.forEach(sheet -> sheet.setFavorite(favorites.contains(sheet.getId())));
    }

    /** Deletes the favourites of these logins: when their member leaves or is erased. */
    public long deleteAllOf(final Collection<String> userIds) {
        return favoriteRepository.deleteAllOf(userIds);
    }

    private String callerOrNull() {
        return Arc.container().requestContext().isActive() ? currentUserService.getUserId() : null;
    }

    private String requireUser() {
        String userId = callerOrNull();
        if (userId == null) {
            throw new ValidationException("Favourites need a login");
        }
        return userId;
    }
}
