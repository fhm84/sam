package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.collections.MyCollection;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.util.List;

/** The collections released to the calling user's ensembles, for their home page (ADR-0021). */
@Path("me/collections")
@Produces(MediaType.APPLICATION_JSON)
public interface MyCollectionsResource {

    /**
     * Returns the collections released to the ensembles of the caller's active seats whose
     * visibility window holds today: upcoming dates first, then the rest by name. Empty without a
     * seat.
     *
     * @return the caller's collections
     */
    @GET
    List<MyCollection> list();
}
