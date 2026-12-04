package de.halbmann.sam.business.shared.boundary;

import java.util.UUID;

/** An {@link EntityRepository} keyed by UUID, which also takes the ID as it comes in a path. */
public interface UuidRepository<E> extends EntityRepository<E, UUID> {

    /** {@link #require(Object)} for an ID from a path or request; a malformed ID answers 400. */
    default E require(final String id) {
        return require(UUID.fromString(id));
    }
}
