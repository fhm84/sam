package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.admin.AntivirusStatus;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/** Admin-only view of the virus scan. It is switched on in the server's configuration, not here. */
@Path("admin/antivirus")
@Produces(MediaType.APPLICATION_JSON)
public interface AdminAntivirusResource {

    /** Asks the scanner; answers after a few seconds at the latest, also when it doesn't. */
    @GET
    AntivirusStatus status();
}
