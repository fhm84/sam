package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.api.entity.shared.ErrorResponse;
import jakarta.ws.rs.core.Response;

/** The JSON error body every exception mapper answers with. */
final class ErrorResponses {

    private ErrorResponses() {}

    /** {@code status} with its code, its reason phrase and {@code message} (may be {@code null}). */
    static Response of(final Response.Status status, final String message) {
        return of(status.getStatusCode(), status.getReasonPhrase(), message);
    }

    /** For a status code that {@link Response.Status} doesn't have. */
    static Response of(final int status, final String reason, final String message) {
        return Response.status(status)
                .entity(new ErrorResponse(status, reason, message))
                .build();
    }
}
