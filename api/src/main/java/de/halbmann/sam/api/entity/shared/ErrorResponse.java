package de.halbmann.sam.api.entity.shared;

/**
 * JSON error response record.
 *
 * @param status the HTTP status code
 * @param error the HTTP reason phrase, e.g. {@code "Not Found"}
 * @param message a human-readable description of the error; may be {@code null}
 * @param code what exactly happened, for the few errors the UI words itself; {@code null} otherwise
 * @param subject what the {@code code} is about, see there; may be {@code null}
 */
public record ErrorResponse(int status, String error, String message, ErrorCode code, String subject) {

    /** An error without a code. */
    public static ErrorResponse of(int status, String error, String message) {
        return new ErrorResponse(status, error, message, null, null);
    }
}
