package de.halbmann.sam.api.entity.sheets;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;

/**
 * A sheet music search result augmented with the subset of instrumentations that match the
 * requesting musician's instruments across their ensemble memberships.
 */
@Data
@EqualsAndHashCode(callSuper = true)
@NoArgsConstructor
public class SheetWithMyParts extends SheetMusicSearchResult {

    List<Instrumentation> myInstrumentations = new ArrayList<>();

    /**
     * Which of {@link #myInstrumentations} the caller's seat prefers ("the 2nd, else the
     * 3rd"). Empty when that is all of them, also without a preference.
     */
    List<UUID> preferredPartIds = new ArrayList<>();

    public SheetWithMyParts(SheetMusic sheet, List<Instrumentation> myInstrumentations, List<UUID> preferredPartIds) {
        super(sheet);
        this.myInstrumentations = myInstrumentations != null ? myInstrumentations : new ArrayList<>();
        this.preferredPartIds = preferredPartIds != null ? preferredPartIds : new ArrayList<>();
    }
}
