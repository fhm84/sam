package de.halbmann.sam.business.members.boundary;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Which members a caller may see (ADR-0021): all of them, or the members with a seat in one of the
 * caller's ensembles. Like {@code SheetReader}, once as JPQL and once as native SQL.
 *
 * @param ensembleIds the ensembles of the caller's active seats; ignored when {@code all}
 */
public record MemberReader(boolean all, Set<UUID> ensembleIds) {

    public static final MemberReader ALL = new MemberReader(true, Set.of());

    public MemberReader {
        ensembleIds = Set.copyOf(ensembleIds);
    }

    public static MemberReader inEnsembles(final Set<UUID> ensembleIds) {
        return new MemberReader(false, ensembleIds);
    }

    /**
     * JPQL condition on the member's ID ({@code path} + {@code "id"}), or {@code null} for all; the
     * parameters it uses are added to {@code params}.
     */
    public String condition(final String path, final Map<String, Object> params) {
        if (all) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        params.put("readerEnsembles", ensembleIds);
        return path + "id in (select seat.member.id from EnsembleMembershipEntity seat"
                + " where seat.ensemble.id in :readerEnsembles)";
    }

    /** The same rule in native SQL, as a condition on {@code memberIdColumn}. */
    public String sqlCondition(final String memberIdColumn, final Map<String, Object> params) {
        if (all) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        params.put("readerEnsembles", ensembleIds);
        return memberIdColumn + " in (select seat.member_id from ensemble_memberships seat"
                + " where seat.ensemble_id in (:readerEnsembles))";
    }

    /** Whether this reader sees the members of the ensemble (its roster). */
    public boolean seesEnsemble(final UUID ensembleId) {
        return all || ensembleIds.contains(ensembleId);
    }
}
