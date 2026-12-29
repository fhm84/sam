package de.halbmann.sam.api.impl;

import io.vertx.core.net.impl.ConnectionBase;
import io.vertx.ext.web.RoutingContext;
import org.jboss.resteasy.reactive.server.ServerResponseFilter;

/**
 * Keeps a download that fails midway from ending like a complete one. The framework closes the
 * connection then, but only after it has sent what is pending, and meanwhile it goes on with the
 * error response: its end marker finishes the download, and the browser reports success.
 */
public class BrokenOffResponseFilter {

    @ServerResponseFilter
    public void cutOff(final RoutingContext routing) {
        // Filters run before a response is sent: one that has begun failed, and this is the error response
        if (routing.response().headWritten() && routing.request().connection() instanceof ConnectionBase connection) {
            // Not connection.close(), which sends what is pending first
            connection.channelHandlerContext().close();
        }
    }
}
