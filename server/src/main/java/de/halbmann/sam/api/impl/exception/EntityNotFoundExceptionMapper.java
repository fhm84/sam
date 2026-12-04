package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * JAX-RS provider mapping {@link EntityNotFoundException} to HTTP 404.
 */
@Provider
public class EntityNotFoundExceptionMapper implements ExceptionMapper<EntityNotFoundException> {

    @Override
    public Response toResponse(EntityNotFoundException exception) {
        return ErrorResponses.of(Response.Status.NOT_FOUND, exception.getMessage());
    }
}
