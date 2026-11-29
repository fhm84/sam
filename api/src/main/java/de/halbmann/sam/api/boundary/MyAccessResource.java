package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.members.MyAccess;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;

/** What the calling user may read (ADR-0021). */
@Path("me/access")
@Produces(MediaType.APPLICATION_JSON)
public interface MyAccessResource {

    /**
     * Returns whether the caller reads the whole archive and whether they have an active seat.
     *
     * @return the caller's access
     */
    @GET
    MyAccess get();
}
