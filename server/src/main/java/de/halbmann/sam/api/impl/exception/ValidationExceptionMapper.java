package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.business.shared.exception.ValidationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * JAX-RS provider mapping {@link ValidationException} to HTTP 400.
 */
@Provider
public class ValidationExceptionMapper implements ExceptionMapper<ValidationException> {

    @Override
    public Response toResponse(ValidationException exception) {
        return ErrorResponses.of(Response.Status.BAD_REQUEST, exception.getMessage());
    }
}
