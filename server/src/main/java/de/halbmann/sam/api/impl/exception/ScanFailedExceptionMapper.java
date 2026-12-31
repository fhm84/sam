package de.halbmann.sam.api.impl.exception;

import de.halbmann.sam.storage.malware.ScanFailedException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;
import lombok.extern.slf4j.Slf4j;

/**
 * JAX-RS provider mapping {@link ScanFailedException} to HTTP 503: uploads wait until the virus
 * scanner answers again, everything else goes on.
 */
@Slf4j
@Provider
public class ScanFailedExceptionMapper implements ExceptionMapper<ScanFailedException> {

    @Override
    public Response toResponse(ScanFailedException exception) {
        log.atWarn().setCause(exception).log("Upload refused: not scanned for viruses");
        return ErrorResponses.of(Response.Status.SERVICE_UNAVAILABLE, exception.getMessage());
    }
}
