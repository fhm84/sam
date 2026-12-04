package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.business.shared.exception.StorageException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;
import lombok.extern.slf4j.Slf4j;

/**
 * JAX-RS provider mapping {@link StorageException} to HTTP 500 (including logging).
 */
@Slf4j
@Provider
public class StorageExceptionMapper implements ExceptionMapper<StorageException> {

    @Override
    public Response toResponse(StorageException exception) {
        log.error("Storage error", exception);
        return ErrorResponses.of(Response.Status.INTERNAL_SERVER_ERROR, exception.getMessage());
    }
}
