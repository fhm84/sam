package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.admin.AccessStatus;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

/** Admin-only view of how reading is restricted. It is set in the server's configuration, not here. */
@Path("admin/access")
@Produces(MediaType.APPLICATION_JSON)
public interface AdminAccessResource {

    /** {@return whether members read only what is released to them} */
    @GET
    AccessStatus status();
}
