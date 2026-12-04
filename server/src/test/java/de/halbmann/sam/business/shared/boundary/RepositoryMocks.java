package de.halbmann.sam.business.shared.boundary;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;

import java.util.UUID;

/** For unit tests with mocked repositories. */
public final class RepositoryMocks {

    private RepositoryMocks() {}

    /**
     * Lets {@code require} on these mocks run as in production, on top of the test's stubbed {@code
     * findByIdOptional}: a mock doesn't run an interface's default methods by itself.
     */
    public static void requireUsesFindByIdOptional(final UuidRepository<?>... repositories) {
        for (UuidRepository<?> repository : repositories) {
            lenient().when(repository.require(anyString())).thenCallRealMethod();
            lenient().when(repository.require(any(UUID.class))).thenCallRealMethod();
            lenient().when(repository.entityName()).thenReturn("Entity");
        }
    }
}
