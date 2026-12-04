package de.halbmann.sam.cli;

import de.halbmann.sam.api.entity.shared.ErrorResponse;
import jakarta.inject.Singleton;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;

/**
 * Central error output for all commands and importers. Prints a concise message by default; the
 * full stack trace when {@code --stacktrace} was given (the inherited option on
 * {@code SamCliCommand} sets the flag here during parsing).
 */
@Singleton
public class CliErrorReporter {

    private boolean stacktrace;

    public void setStacktrace(final boolean stacktrace) {
        this.stacktrace = stacktrace;
    }

    public boolean isStacktrace() {
        return stacktrace;
    }

    public void printError(final String message, final Exception e) {
        final String detail = detail(e);
        System.err.println(message + (detail != null ? ": " + detail : ""));
        if (stacktrace) {
            e.printStackTrace(System.err);
        } else {
            System.err.println("  (re-run with --stacktrace for the full stack trace)");
        }
    }

    /**
     * What went wrong, in the server's words where it sent some: a refused request (400, 409 …)
     * carries an {@link ErrorResponse} whose message names the cause, e.g. "still credited on 2
     * sheets". Otherwise the exception's own message.
     */
    static String detail(final Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof WebApplicationException wae) {
                final String server = serverMessage(wae.getResponse());
                if (server != null) {
                    return "HTTP " + wae.getResponse().getStatus() + " – " + server;
                }
                break;
            }
        }
        return e.getMessage();
    }

    private static String serverMessage(final Response response) {
        if (response == null || !response.hasEntity()) {
            return null;
        }
        try {
            final ErrorResponse body = response.readEntity(ErrorResponse.class);
            return body != null && body.message() != null && !body.message().isBlank() ? body.message() : null;
        } catch (RuntimeException notAnErrorBody) {
            // Not JSON, or already read: fall back to the exception's message
            return null;
        }
    }
}
