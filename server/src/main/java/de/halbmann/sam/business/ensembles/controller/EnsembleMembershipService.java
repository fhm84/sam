package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleVoiceRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleMembershipEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.shared.event.InstrumentUses;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.security.MemberAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class EnsembleMembershipService {

    @Inject
    MemberAccessPolicy memberAccessPolicy;

    @Inject
    EnsembleMembershipRepository membershipRepository;

    @Inject
    EnsembleMembershipMapper membershipMapper;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    MemberRepository memberRepository;

    @Inject
    EnsembleVoiceRepository voiceRepository;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    MembershipLog membershipLog;

    /**
     * Fails with 404 when the caller may not see this ensemble's roster (ADR-0021: with
     * released-only reading on, only the rosters of the caller's own ensembles).
     */
    public void requireRosterVisible(final String ensembleId) {
        if (!memberAccessPolicy.reader().seesEnsemble(UUID.fromString(ensembleId))) {
            throw new EntityNotFoundException("Ensemble", ensembleId);
        }
    }

    public List<EnsembleMembership> getMembers(final String ensembleId) {
        return membershipRepository.findByEnsemble(UUID.fromString(ensembleId)).stream()
                .map(membershipMapper::toDto)
                .toList();
    }

    public EnsembleMembership addMember(final String ensembleId, final CreateEnsembleMembership dto) {
        final EnsembleEntity ensemble = ensembleRepository.require(ensembleId);

        final MemberEntity member = memberRepository.require(dto.getMemberId());

        final boolean joins = isInBand(member) && !membershipRepository.hasSeat(member, ensemble);

        final EnsembleMembershipEntity entity = membershipMapper.fromCreateDto(dto);
        entity.setEnsemble(ensemble);
        entity.setMember(member);
        entity.setVoice(resolveVoice(dto.getVoiceId()));
        entity.setInstrument(resolveInstrument(dto.getInstrumentId()));
        entity.setRole(dto.getRole() != null ? dto.getRole() : EnsembleRole.MEMBER);
        setPreferredParts(entity, dto.getPreferredParts());
        membershipRepository.persistAndFlush(entity);

        final List<EnsembleMembershipEntity> otherVoiceSeats = otherVoiceSeats(entity);
        if (dto.getRole() == null) {
            // Without an explicit role a new voice seat joins the role its voice siblings share
            sharedRole(entity, otherVoiceSeats).ifPresent(entity::setRole);
        } else if (entity.getVoice() != null) {
            // An explicit role on a new voice seat applies to the member's other voice seats
            otherVoiceSeats.forEach(other -> other.setRole(dto.getRole()));
            otherVoiceSeats.forEach(EnsembleMembershipService::requireInstrument);
        }
        requireInstrument(entity);
        if (joins) {
            membershipLog.joined(member.getId(), ensemble.getId());
        }
        return membershipMapper.toDto(entity);
    }

    public EnsembleMembership updateMember(
            final String ensembleId, final String memberId, final EnsembleMembership dto) {
        final EnsembleMembershipEntity entity = findSeat(ensembleId, memberId);

        final EnsembleRole previousRole = entity.getRole();
        membershipMapper.update(entity, dto);
        entity.setVoice(resolveVoice(dto.getVoiceId()));
        entity.setInstrument(resolveInstrument(dto.getInstrumentId()));
        setPreferredParts(entity, dto.getPreferredParts());
        if (dto.getRole() == null) {
            // Restore before querying: the query flushes the seat, and the role column is not null
            entity.setRole(previousRole);
        }
        final List<EnsembleMembershipEntity> otherVoiceSeats = otherVoiceSeats(entity);
        if (entity.getRole() != previousRole) {
            // A changed role on a voice seat applies to the member's other voice seats
            if (entity.getVoice() != null) {
                otherVoiceSeats.forEach(other -> other.setRole(entity.getRole()));
                otherVoiceSeats.forEach(EnsembleMembershipService::requireInstrument);
            }
        } else {
            // A seat that moves onto a voice joins the role its voice siblings already share
            sharedRole(entity, otherVoiceSeats).ifPresent(entity::setRole);
        }
        requireInstrument(entity);
        return membershipMapper.toDto(entity);
    }

    public void deleteMember(final String ensembleId, final String memberId) {
        final EnsembleMembershipEntity seat = findSeat(ensembleId, memberId);
        final MemberEntity member = seat.getMember();
        final EnsembleEntity ensemble = seat.getEnsemble();
        membershipRepository.delete(seat);
        if (isInBand(member) && !membershipRepository.hasSeat(member, ensemble)) {
            membershipLog.left(member.getId(), ensemble.getId());
        }
    }

    /** A former member keeps their seats, but left with the band, not when a seat changes. */
    private static boolean isInBand(final MemberEntity member) {
        return member.getMembershipStatus() != MembershipStatus.FORMER;
    }

    /** The seat, if it belongs to the ensemble named in the path; a seat of another ensemble is a 404. */
    private EnsembleMembershipEntity findSeat(final String ensembleId, final String memberId) {
        return membershipRepository
                .findByIdOptional(UUID.fromString(memberId))
                .filter(seat -> seat.getEnsemble().getId().equals(UUID.fromString(ensembleId)))
                .orElseThrow(() -> new EntityNotFoundException("EnsembleMembership", memberId));
    }

    /**
     * The member's other voice seats in the seat's ensemble. A member's voice seats share one role;
     * the seat without a voice (e.g. the conductor's) keeps its own.
     */
    private List<EnsembleMembershipEntity> otherVoiceSeats(final EnsembleMembershipEntity seat) {
        return membershipRepository.findOtherVoiceSeats(seat);
    }

    /** The role the member's other voice seats share, if the seat is a voice seat and has siblings. */
    private static Optional<EnsembleRole> sharedRole(
            final EnsembleMembershipEntity seat, final List<EnsembleMembershipEntity> otherVoiceSeats) {
        if (seat.getVoice() == null || otherVoiceSeats.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(otherVoiceSeats.getFirst().getRole());
    }

    /**
     * Substitutes and guests read only their seats' instruments' parts (ADR-0021): a {@code
     * SUBSTITUTE} / {@code GUEST} seat without an instrument would read released sheets without any
     * part. Checked on the seat and on the voice seats its role spreads to; the transaction rolls back.
     */
    private static void requireInstrument(final EnsembleMembershipEntity seat) {
        if ((seat.getRole() == EnsembleRole.SUBSTITUTE || seat.getRole() == EnsembleRole.GUEST)
                && seat.getInstrument() == null) {
            throw new ValidationException("A " + seat.getRole()
                    + " seat needs an instrument: substitutes and guests read only their instruments' parts");
        }
    }

    /** {@code null} keeps what the seat has: a client that doesn't know the list must not clear it. */
    private static void setPreferredParts(final EnsembleMembershipEntity seat, final List<Integer> partNumbers) {
        if (partNumbers == null) {
            return;
        }
        if (partNumbers.stream().anyMatch(number -> number == null || number < 1 || number > 9)
                || new HashSet<>(partNumbers).size() != partNumbers.size()) {
            throw new ValidationException("Preferred parts are numbers from 1 to 9, each at most once");
        }
        seat.setPreferredParts(new ArrayList<>(partNumbers));
    }

    private EnsembleVoiceEntity resolveVoice(final UUID voiceId) {
        if (voiceId == null) {
            return null;
        }
        return voiceRepository.require(voiceId);
    }

    private InstrumentEntity resolveInstrument(final String instrumentId) {
        if (instrumentId == null) {
            return null;
        }
        return instrumentRepository.require(instrumentId);
    }

    /** Counts what still uses an instrument about to be deleted (see {@link InstrumentUses}). */
    void onInstrumentUses(@Observes final InstrumentUses uses) {
        uses.add(membershipRepository.countByInstrument(uses.instrumentId()), "ensemble seat(s)");
    }
}
