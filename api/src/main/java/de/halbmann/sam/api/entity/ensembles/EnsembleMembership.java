package de.halbmann.sam.api.entity.ensembles;

import de.halbmann.sam.api.entity.members.Member;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * Represents a member's seat in an ensemble, optionally tied to a specific voice and instrument. A
 * member may have multiple seats in the same ensemble (one per voice, e.g. when doubling on two
 * instruments), which share one role. A seat without a voice (e.g. the conductor's) has its own role.
 */
@Data
@EqualsAndHashCode
public class EnsembleMembership {

    UUID id;

    /** The member who holds this seat. */
    @NotNull
    Member member;

    /** The voice this member fills, or null for conductor/non-playing roles. */
    UUID voiceId;

    /** Display label of the voice — read-only, populated from the referenced EnsembleVoice. */
    String voiceLabel;

    /** The instrument this member plays in this ensemble, or null for conductor roles. */
    String instrumentId;

    /** Display name of the instrument — read-only, populated from the referenced Instrument. */
    String instrumentName;

    /** The member's role in this ensemble; {@code MEMBER} when omitted. */
    EnsembleRole role;

    /** Last day the seat counts (inclusive), e.g. a substitute's; {@code null}: open-ended. */
    LocalDate activeUntil;

    /**
     * Which of the instrument's parts the member plays, by part number (1 to 9) and best first: {@code
     * [2, 3]} is "the 2nd, else the 3rd". Empty: no preference. On update, {@code null} keeps the
     * stored list.
     */
    List<Integer> preferredParts;
}
