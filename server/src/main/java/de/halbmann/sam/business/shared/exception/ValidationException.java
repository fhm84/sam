package de.halbmann.sam.business.shared.exception;

/**
 * Business exception for invalid request parameters (maps to 400).
 */
public class ValidationException extends RuntimeException {

    public ValidationException(String message) {
        super(message);
    }

    public ValidationException(String message, Throwable cause) {
        super(message, cause);
    }
}
