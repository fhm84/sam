package de.halbmann.sam.business.collections.boundary;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import java.util.Map;
import java.util.UUID;

/**
 * Which setlists are performances of their pieces (ADR-0025): those {@code reader} may see whose day
 * is over, drafts left out. Archived ones count.
 *
 * @param ensembleId only this ensemble's; {@code null} for everyone's
 */
public record Performances(CollectionReader reader, UUID ensembleId) {

    /**
     * The condition on a setlist ({@code path} prefixes its fields, e.g. {@code "sc."}); its
     * parameters are added to {@code params}. Columns are named like the fields, so the text holds
     * for JPQL and native SQL; SQL takes enum values by their names.
     */
    public String condition(final String path, final Map<String, Object> params) {
        params.put("setlist", CollectionType.SETLIST);
        params.put("noDraft", CollectionVisibility.PRIVATE);
        params.put("today", reader.today());
        String condition =
                path + "type = :setlist AND " + path + "visibility <> :noDraft AND " + path + "date < :today";
        if (ensembleId != null) {
            params.put("performingEnsemble", ensembleId);
            condition += " AND " + path + "ensembleId = :performingEnsemble";
        }
        String visible = reader.condition(path, params);
        return visible == null ? condition : condition + " AND " + visible;
    }
}
