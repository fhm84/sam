package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.ensembles.NearCompleteSheet;
import de.halbmann.sam.business.ensembles.entity.CoverageSnapshotEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@ApplicationScoped
public class CoverageSnapshotRepository implements UuidRepository<CoverageSnapshotEntity> {
    @Override
    public String entityName() {
        return "CoverageSnapshot";
    }

    /** Writes the timestamps in UTC like every entity: {@code now()} alone follows the session's time zone. */
    public void upsert(EnsembleEntity ensemble, SheetMusicEntity sheet, CoverageResult result, String detailsJson) {
        getEntityManager()
                .createNativeQuery("INSERT INTO coverage_snapshots"
                        + " (id, version, created, lastUpdate, ensemble_id, sheet_id, score, status, missingRequired, details)"
                        + " VALUES (gen_random_uuid(), 0, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC', :ensembleId, :sheetId, :score, :status, :missingRequired, cast(:details as jsonb))"
                        + " ON CONFLICT (ensemble_id, sheet_id) DO UPDATE SET"
                        + "  score = EXCLUDED.score,"
                        + "  status = EXCLUDED.status,"
                        + "  missingRequired = EXCLUDED.missingRequired,"
                        + "  details = EXCLUDED.details,"
                        + "  lastUpdate = now() AT TIME ZONE 'UTC',"
                        + "  version = coverage_snapshots.version + 1")
                .setParameter("ensembleId", ensemble.getId())
                .setParameter("sheetId", sheet.getId())
                .setParameter("score", result.getCoverageScore())
                .setParameter("status", result.getStatus().name())
                .setParameter("missingRequired", result.isMissingRequired())
                .setParameter("details", detailsJson)
                .executeUpdate();
    }

    public List<CoverageSnapshotEntity> findByEnsemble(UUID ensembleId) {
        return list("ensemble.id", ensembleId);
    }

    public List<CoverageSnapshotEntity> findByEnsembleAndSheets(UUID ensembleId, List<UUID> sheetIds) {
        if (sheetIds.isEmpty()) {
            return List.of();
        }
        return list("ensemble.id = ?1 and sheet.id in ?2", ensembleId, sheetIds);
    }

    /** Snapshots with {@code INCOMPLETE} status for the ensemble, worst coverage score first. */
    public List<CoverageSnapshotEntity> findIncompleteByEnsemble(UUID ensembleId, int limit) {
        return find("ensemble.id = ?1 and status = ?2 order by score", ensembleId, CoverageStatus.INCOMPLETE)
                .page(0, limit)
                .list();
    }

    public Optional<CoverageSnapshotEntity> findByEnsembleAndSheet(UUID ensembleId, UUID sheetId) {
        return find("ensemble.id = ?1 and sheet.id = ?2", ensembleId, sheetId).firstResultOptional();
    }

    public void deleteByEnsemble(UUID ensembleId) {
        delete("ensemble.id", ensembleId);
    }

    /** How many sheets have each status for the ensemble; a status without any is left out. */
    public Map<CoverageStatus, Long> countByStatus(final UUID ensembleId) {
        return getEntityManager()
                .createQuery(
                        "select c.status, count(c) from CoverageSnapshotEntity c where c.ensemble.id = :ensemble"
                                + " group by c.status",
                        Object[].class)
                .setParameter("ensemble", ensembleId)
                .getResultStream()
                .collect(Collectors.toMap(row -> (CoverageStatus) row[0], row -> (Long) row[1]));
    }

    /**
     * The voices of each of the ensemble's snapshots, from their details; {@code blocking} is a
     * required voice below its minimum, which keeps the sheet from being playable.
     */
    private static final String VOICES_CTE = """
            with v as (
              select d.*, d.required and d.effective < d.minimum as blocking
              from (
                select c.sheet_id, c.score,
                       cast(e ->> 'voiceId' as uuid) as voice_id,
                       cast(e ->> 'required' as boolean) as required,
                       cast(e ->> 'effectiveCount' as double precision) as effective,
                       cast(e ->> 'minCount' as integer) as minimum
                from coverage_snapshots c cross join lateral jsonb_array_elements(c.details) e
                where c.ensemble_id = :ensemble
              ) d
            ),
            near as (
              select sheet_id, score, min(cast(voice_id as text)) as voice_id
              from v where blocking group by sheet_id, score having count(*) = 1
            )
            """;

    /** Sheets that lack a voice, and those of them that lack no other required one. */
    public record VoiceGapCount(long missing, long onlyGap) {
        public static final VoiceGapCount NONE = new VoiceGapCount(0, 0);
    }

    /** By voice ID. */
    public Map<UUID, VoiceGapCount> countVoiceGaps(final UUID ensembleId) {
        List<Object[]> rows = getEntityManager()
                .createNativeQuery(VOICES_CTE + """
                        select v.voice_id,
                               count(*) filter (where v.blocking or v.effective = 0),
                               count(*) filter (where v.blocking and n.sheet_id is not null)
                        from v left join near n on n.sheet_id = v.sheet_id
                        group by v.voice_id
                        """, Object[].class)
                .setParameter("ensemble", ensembleId)
                .getResultList();
        return rows.stream()
                .collect(Collectors.toMap(
                        row -> (UUID) row[0],
                        row -> new VoiceGapCount(((Number) row[1]).longValue(), ((Number) row[2]).longValue())));
    }

    /** Sheets that lack exactly these required voices. */
    public record BlockedSheets(Set<UUID> voiceIds, long sheets) {}

    /** The sheets that lack one or two required voices, counted by which ones. */
    public List<BlockedSheets> countBlockedByUpToTwo(final UUID ensembleId) {
        List<Object[]> rows = getEntityManager()
                .createNativeQuery(VOICES_CTE + """
                        select first, second, count(*)
                        from (
                          select min(cast(voice_id as text)) as first, max(cast(voice_id as text)) as second
                          from v where blocking group by sheet_id having count(*) <= 2
                        ) blocked
                        group by first, second
                        """, Object[].class)
                .setParameter("ensemble", ensembleId)
                .getResultList();
        return rows.stream()
                .map(row -> new BlockedSheets(
                        Stream.of(row[0], row[1])
                                .map(id -> UUID.fromString((String) id))
                                .collect(Collectors.toSet()),
                        ((Number) row[2]).longValue()))
                .toList();
    }

    /** Sheets with exactly one required voice missing, {@code voiceId} if given; best coverage score first. */
    public PaginatedEntities<NearCompleteSheet> findNearComplete(
            final UUID ensembleId, final UUID voiceId, final int page, final int size) {
        Map<String, Object> params = new HashMap<>();
        params.put("ensemble", ensembleId);
        String from = " from near n join ensemble_voices voice on cast(voice.id as text) = n.voice_id";
        if (voiceId != null) {
            from += " and voice.id = :voice";
            params.put("voice", voiceId);
        }
        var sheets = getEntityManager()
                .createNativeQuery(
                        VOICES_CTE + "select s.id, s.title, composer.name, arranger.name, voice.id, voice.label" + from
                                + " join sheets s on s.id = n.sheet_id"
                                + " left join persons composer on composer.id = s.composer_id"
                                + " left join persons arranger on arranger.id = s.arranger_id"
                                + " order by n.score desc, s.title, s.id",
                        Object[].class)
                .setFirstResult(page * size)
                .setMaxResults(size);
        var total = getEntityManager().createNativeQuery(VOICES_CTE + "select count(*)" + from);
        params.forEach((name, value) -> {
            sheets.setParameter(name, value);
            total.setParameter(name, value);
        });
        List<Object[]> rows = sheets.getResultList();
        return new PaginatedEntities<>(
                rows.stream().map(CoverageSnapshotRepository::toNearComplete).toList(),
                ((Number) total.getSingleResult()).longValue());
    }

    private static NearCompleteSheet toNearComplete(final Object[] row) {
        NearCompleteSheet sheet = new NearCompleteSheet();
        sheet.setSheetId((UUID) row[0]);
        sheet.setTitle((String) row[1]);
        sheet.setComposer((String) row[2]);
        sheet.setArranger((String) row[3]);
        sheet.setVoiceId((UUID) row[4]);
        sheet.setVoiceLabel((String) row[5]);
        return sheet;
    }
}
