package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.home.ActivityEntry;
import de.halbmann.sam.api.entity.home.InboxStats;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.util.List;

/** The music librarian's inbox on the start page. */
@Path("home")
@Produces(MediaType.APPLICATION_JSON)
public interface HomeResource {

    /** {@return what waits for the librarian, and how much is new} */
    @GET
    @Path("inbox-stats")
    InboxStats inboxStats();

    /** {@return what happened in the archive in the last 30 days, newest first, ten entries at most} */
    @GET
    @Path("activity")
    List<ActivityEntry> activity();
}
