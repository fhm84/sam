package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.api.entity.shared.ErrorCode;
import de.halbmann.sam.api.entity.shared.ErrorResponse;
import de.halbmann.sam.storage.malware.InfectedFileException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

/**
 * JAX-RS provider mapping {@link InfectedFileException} to HTTP 422: the request was fine, the
 * file's content isn't acceptable.
 */
@Provider
public class InfectedFileExceptionMapper implements ExceptionMapper<InfectedFileException> {

    /** Not in {@link Response.Status}. */
    private static final int UNPROCESSABLE_CONTENT = 422;

    @Override
    public Response toResponse(InfectedFileException exception) {
        return ErrorResponses.of(new ErrorResponse(
                UNPROCESSABLE_CONTENT,
                "Unprocessable Content",
                exception.getMessage(),
                ErrorCode.INFECTED_FILE,
                exception.signature()));
    }
}
