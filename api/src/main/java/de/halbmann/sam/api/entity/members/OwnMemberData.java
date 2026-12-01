package de.halbmann.sam.api.entity.members;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;

/**
 * Everything SAM stores about the calling member (GDPR, Art. 15): the full profile, personal data
 * included, their ensemble seats and their login's favourites.
 */
@Data
public class OwnMemberData {

    Member member;

    List<OwnSeat> seats = new ArrayList<>();

    /** The favourites the caller may read, by title. */
    List<OwnFavorite> favorites = new ArrayList<>();

    /** How many more favourites name sheets the caller can't read at the moment (not released to them). */
    int hiddenFavorites;
}
