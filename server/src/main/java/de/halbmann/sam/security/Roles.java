package de.halbmann.sam.security;

/** Keycloak realm role names used in {@code @RolesAllowed} across all resource implementations. */
public final class Roles {

    public static final String ADMIN = "admin";
    public static final String MUSIC_LIBRARIAN = "music_librarian";

    /**
     * Derived from an active {@code CONDUCTOR} seat ({@link ConductorRoleAugmentor}), not granted by
     * the login provider: lets conductors reach the collection writes, which then check that the
     * collection belongs to an ensemble they conduct (ADR-0021).
     */
    public static final String CONDUCTOR = "conductor";

    private Roles() {}
}
