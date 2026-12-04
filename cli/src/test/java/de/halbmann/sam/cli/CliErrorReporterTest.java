package de.halbmann.sam.cli;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import de.halbmann.sam.api.entity.shared.ErrorResponse;
import jakarta.ws.rs.ProcessingException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

class CliErrorReporterTest {

    private static WebApplicationException refused(final ErrorResponse body) {
        final Response response = mock(Response.class);
        when(response.getStatus()).thenReturn(409);
        when(response.hasEntity()).thenReturn(body != null);
        if (body != null) {
            when(response.readEntity(ErrorResponse.class)).thenReturn(body);
        }
        return new WebApplicationException("Received: 'Conflict, status code 409'", response);
    }

    @Test
    void refusedRequest_showsTheServersMessage() {
        final var e = refused(new ErrorResponse(409, "Conflict", "Person is credited on 2 sheets"));
        assertEquals("HTTP 409 – Person is credited on 2 sheets", CliErrorReporter.detail(e));
    }

    @Test
    void wrappedRefusal_isFoundInTheCauses() {
        final var e = new ProcessingException(
                "import failed", refused(new ErrorResponse(409, "Conflict", "Name already taken")));
        assertEquals("HTTP 409 – Name already taken", CliErrorReporter.detail(e));
    }

    @Test
    void noErrorBody_keepsTheExceptionsMessage() {
        assertEquals("Received: 'Conflict, status code 409'", CliErrorReporter.detail(refused(null)));
        assertEquals("disk full", CliErrorReporter.detail(new IllegalStateException("disk full")));
    }
}
