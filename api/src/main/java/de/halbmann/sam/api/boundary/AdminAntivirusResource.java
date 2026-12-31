package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.admin.AntivirusStatus;
import de.halbmann.sam.api.entity.admin.StoredFilesScan;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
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

    /** The scan of the stored files: the one that runs, or else the last one. */
    @GET
    @Path("stored-files")
    StoredFilesScan storedFiles();

    /**
     * Starts scanning every stored file, in the background: it takes as long as ClamAV needs for the
     * whole archive. While one runs, this starts no second one. It reports and changes nothing.
     *
     * @return the scan as of now; 409 if the virus scan is switched off
     */
    @POST
    @Path("stored-files")
    StoredFilesScan scanStoredFiles();
}
