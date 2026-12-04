package de.halbmann.sam.business.sheets.controller;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;

import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.sheets.boundary.FavoriteRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.CurrentUserService;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/** A sheet deleted between the existence check and the insert answers 404, not 500. */
@QuarkusTest
class FavoriteServiceTest {

    private static final String USER = "sub-favorite-service";

    @Inject
    FavoriteService favoriteService;

    private final FavoriteRepository favoriteRepository = Mockito.mock(FavoriteRepository.class);
    private final SheetRepository sheetRepository = Mockito.mock(SheetRepository.class);
    private final CurrentUserService currentUserService = Mockito.mock(CurrentUserService.class);
    private final UUID sheetId = UUID.randomUUID();

    @BeforeEach
    void mocks() {
        QuarkusMock.installMockForType(favoriteRepository, FavoriteRepository.class);
        QuarkusMock.installMockForType(sheetRepository, SheetRepository.class);
        QuarkusMock.installMockForType(currentUserService, CurrentUserService.class);
        when(currentUserService.getUserId()).thenReturn(USER);
        when(sheetRepository.findByIdOptional(sheetId)).thenReturn(Optional.of(Mockito.mock(SheetMusicEntity.class)));
    }

    @Test
    void sheetDeletedMeanwhile_isNotFound() {
        doThrow(violation("fk_user_favorites_sheet")).when(favoriteRepository).add(eq(USER), any());

        assertThrows(EntityNotFoundException.class, () -> favoriteService.add(sheetId.toString()));
    }

    @Test
    void otherConstraint_isNotHidden() {
        ConstraintViolationException other = violation("some_other_constraint");
        doThrow(other).when(favoriteRepository).add(eq(USER), any());

        assertSame(
                other, assertThrows(ConstraintViolationException.class, () -> favoriteService.add(sheetId.toString())));
    }

    private static ConstraintViolationException violation(String constraint) {
        return new ConstraintViolationException("violation", new SQLException("violation", "23503"), constraint);
    }
}
