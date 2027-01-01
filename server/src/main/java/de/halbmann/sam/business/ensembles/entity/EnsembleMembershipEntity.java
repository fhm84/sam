package de.halbmann.sam.business.ensembles.entity;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.shared.entity.AbstractEntity;
import jakarta.persistence.*;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.envers.Audited;
import org.hibernate.type.SqlTypes;

@Getter
@Setter
@Entity
@Audited
@Table(name = "ensemble_memberships")
public class EnsembleMembershipEntity extends AbstractEntity {

    @ManyToOne(optional = false)
    MemberEntity member;

    @ManyToOne(optional = false)
    EnsembleEntity ensemble;

    /** The voice this member fills, or null for conductor/non-playing roles. */
    @ManyToOne
    EnsembleVoiceEntity voice;

    /** The instrument this member plays in this ensemble, or null for conductor roles. */
    @ManyToOne
    InstrumentEntity instrument;

    @Enumerated(EnumType.STRING)
    EnsembleRole role = EnsembleRole.MEMBER;

    /** Last day the seat counts (inclusive), e.g. a substitute's; {@code null}: open-ended. */
    LocalDate activeUntil;

    /**
     * Which of the instrument's parts the member plays, by part number and best first: {@code [2, 3]}
     * is "the 2nd, else the 3rd". Empty: no preference.
     */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(nullable = false)
    List<Integer> preferredParts = new ArrayList<>();
}
