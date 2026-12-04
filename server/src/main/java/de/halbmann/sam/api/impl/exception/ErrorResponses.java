package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.api.entity.shared.ErrorResponse;
import jakarta.ws.rs.core.Response;

/** The JSON error body every exception mapper answers with. */
final class ErrorResponses {

    private ErrorResponses() {}

    /** {@code status} with its code, its reason phrase and {@code message} (may be {@code null}). */
    static Response of(final Response.Status status, final String message) {
        return Response.status(status)
                .entity(new ErrorResponse(status.getStatusCode(), status.getReasonPhrase(), message))
                .build();
    }
}
