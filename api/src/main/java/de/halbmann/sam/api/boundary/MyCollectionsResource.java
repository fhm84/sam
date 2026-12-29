package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.collections.MyCollection;
import de.halbmann.sam.api.entity.collections.NextConcert;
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

    /**
     * Returns the soonest setlist dated today or later. Of the caller's own ensembles first: for
     * members one that is released to them, for the music librarian and conductors also one that
     * isn't yet. The music librarian and the admin get another ensemble's when their own have none.
     * Drafts don't count.
     *
     * @return the next concert, or 204 when there is none
     */
    @GET
    @Path("next-concert")
    NextConcert nextConcert();
}
