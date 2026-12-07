package de.halbmann.sam.business.members.boundary;

import static de.halbmann.sam.business.shared.boundary.QueryConditions.and;

import de.halbmann.sam.api.entity.members.MemberFilterRequest;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.api.entity.shared.SortOrder;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.persons.boundary.PersonRepository;
import de.halbmann.sam.business.shared.boundary.LikePatterns;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.SortFieldValidator;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.hibernate.orm.panache.PanacheQuery;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.Query;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@ApplicationScoped
public class MemberRepository implements UuidRepository<MemberEntity> {
    @Override
    public String entityName() {
        return "Member";
    }

    /** Members are sorted by the person's name only. */
    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of("name");

    /** Whether the member linked to this login may read the whole archive; {@code false} without one. */
    public boolean hasFullArchiveAccess(final String userId) {
        return count("userId = :userId and fullArchiveAccess = true", Map.of("userId", userId)) > 0;
    }

    public Optional<MemberEntity> findByUserId(String userId) {
        return find("userId = :userId", Map.of("userId", userId)).firstResultOptional();
    }

    /**
     * Members sorted by name, filtered by status and by a name search that matches like the person
     * search (substring, trigram word similarity, phonetic code).
     */
    public PaginatedEntities<MemberEntity> findPage(final MemberFilterRequest filter, final MemberReader reader) {
        if (filter.getSortBy() != null) {
            SortFieldValidator.validate(filter.getSortBy(), ALLOWED_SORT_FIELDS);
        }
        final boolean descending = filter.getSortBy() != null && filter.getSortOrder() == SortOrder.DESC;
        if (filter.getName() == null || filter.getName().isBlank()) {
            return findPageWithoutNameSearch(filter, descending, reader);
        }
        return searchByName(filter, descending, reader);
    }

    /** Whether {@code reader} may see the member; {@code false} also when it doesn't exist. */
    public boolean isVisible(final UUID memberId, final MemberReader reader) {
        final Map<String, Object> params = new HashMap<>();
        params.put("memberId", memberId);
        final String visible = reader.condition("", params);
        return count("id = :memberId" + and(visible), params) > 0;
    }

    private PaginatedEntities<MemberEntity> findPageWithoutNameSearch(
            final MemberFilterRequest filter, final boolean descending, final MemberReader reader) {
        final Sort.Direction direction = descending ? Sort.Direction.Descending : Sort.Direction.Ascending;
        // id as the tiebreaker, as in the name search: members may share a name
        final Sort sort = Sort.by("person.name", direction).and("id", direction);
        final List<String> where = new ArrayList<>();
        final Map<String, Object> params = new HashMap<>();
        if (filter.getStatus() != null) {
            where.add("membershipStatus = :status");
            params.put("status", filter.getStatus());
        }
        final String visible = reader.condition("", params);
        if (visible != null) {
            where.add(visible);
        }
        final PanacheQuery<MemberEntity> query =
                where.isEmpty() ? findAll(sort) : find(String.join(" and ", where), sort, params);
        return Paging.page(query, filter);
    }

    @SuppressWarnings("unchecked")
    private PaginatedEntities<MemberEntity> searchByName(
            final MemberFilterRequest filter, final boolean descending, final MemberReader reader) {
        final Map<String, Object> readerParams = new HashMap<>();
        final String visible = reader.sqlCondition("m.id", readerParams);
        final String where = PersonRepository.nameMatches("p.name", "p.name_phonetic")
                + (filter.getStatus() != null ? " AND m.membershipStatus = :status" : "")
                + and(visible);
        final String from = " FROM members m JOIN persons p ON p.id = m.id WHERE " + where;

        final long total = ((Number) withSearchParameters(
                                getEntityManager().createNativeQuery("SELECT COUNT(*)" + from), filter, readerParams)
                        .getSingleResult())
                .longValue();
        final List<UUID> ids = withSearchParameters(
                        getEntityManager()
                                .createNativeQuery("SELECT m.id" + from + " ORDER BY p.name "
                                        + (descending ? "DESC" : "ASC") + ", m.id LIMIT :limit OFFSET :offset"),
                        filter,
                        readerParams)
                .setParameter("limit", filter.getSize())
                .setParameter("offset", (long) filter.getPage() * filter.getSize())
                .getResultList();
        return new PaginatedEntities<>(findInOrder(ids, MemberEntity::getId), total);
    }

    private static Query withSearchParameters(
            final Query query, final MemberFilterRequest filter, final Map<String, Object> readerParams) {
        final String name = filter.getName().trim();
        query.setParameter("name", name).setParameter("namePattern", LikePatterns.escape(name));
        readerParams.forEach(query::setParameter);
        if (filter.getStatus() != null) {
            query.setParameter("status", filter.getStatus().name());
        }
        return query;
    }

    /** Former members who left before {@code cutoff}: their retention period is over. */
    public List<MemberEntity> findFormerLeftBefore(final LocalDate cutoff) {
        return list("membershipStatus = ?1 and leftAt < ?2", MembershipStatus.FORMER, cutoff);
    }

    /** How many members play the instrument (their list of instruments, not a seat). */
    public long countPlaying(final String instrumentId) {
        return getEntityManager()
                .createQuery(
                        "select count(mi) from MemberInstrumentEntity mi where mi.instrument.id = :instrumentId",
                        Long.class)
                .setParameter("instrumentId", instrumentId)
                .getSingleResult();
    }
}
