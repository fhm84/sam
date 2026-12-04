package de.halbmann.sam.business.shared.boundary;

/**
 * Joins an optional query condition, such as the access readers' ({@code null} when they read
 * everything), into JPQL or SQL.
 */
public final class QueryConditions {

    private QueryConditions() {}

    /** {@code " and <condition>"}, or nothing for {@code null}. */
    public static String and(final String condition) {
        return condition == null ? "" : " and " + condition;
    }

    /** {@code " where <condition>"}, or nothing for {@code null}. */
    public static String where(final String condition) {
        return condition == null ? "" : " where " + condition;
    }
}
