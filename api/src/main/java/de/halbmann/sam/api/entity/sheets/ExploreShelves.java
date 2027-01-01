package de.halbmann.sam.api.entity.sheets;

import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Curated groupings of sheets shown on the Sheets Overview's Explore view.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ExploreShelves {

    /** Short pieces, usable as warm-ups, encores, or to fit one more piece into a program. */
    List<SheetMusicSearchResult> quickFillers = new ArrayList<>();

    /** Long pieces, usable as closers, overtures, or medleys. */
    List<SheetMusicSearchResult> bigFinishes = new ArrayList<>();

    /** Sheets added recently, newest first. */
    List<SheetMusicSearchResult> recentlyAdded = new ArrayList<>();

    /** Played most often within the last 12 months, by the requested ensemble if there is one. */
    List<SheetMusicSearchResult> crowdPleasers = new ArrayList<>();

    /** Never played, as far as the caller may see the setlists; by the requested ensemble if there is one. */
    List<SheetMusicSearchResult> hiddenGems = new ArrayList<>();

    /**
     * Coverage status {@code INCOMPLETE} for the requested ensemble. Empty when no ensemble is
     * selected or no coverage snapshot has been computed yet.
     */
    List<SheetMusicSearchResult> needsAttention = new ArrayList<>();

    List<TagCount> tagCloud = new ArrayList<>();
}
