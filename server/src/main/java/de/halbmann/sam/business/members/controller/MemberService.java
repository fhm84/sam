package de.halbmann.sam.business.members.controller;

import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.members.MemberContact;
import de.halbmann.sam.api.entity.members.MemberFilterRequest;
import de.halbmann.sam.api.entity.members.MemberInstrument;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.api.entity.members.OwnFavorite;
import de.halbmann.sam.api.entity.members.OwnMemberData;
import de.halbmann.sam.api.entity.members.OwnSeat;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.ensembles.controller.MembershipLog;
import de.halbmann.sam.business.eventlog.boundary.EventLogRepository;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.members.boundary.MemberReader;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.members.entity.MemberInstrumentEntity;
import de.halbmann.sam.business.persons.boundary.PersonRepository;
import de.halbmann.sam.business.persons.controller.PersonService;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.event.InstrumentUses;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.controller.FavoriteService;
import de.halbmann.sam.security.MemberAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class MemberService {

    @Inject
    MemberAccessPolicy memberAccessPolicy;

    @Inject
    MemberRepository memberRepository;

    @Inject
    PersonRepository personRepository;

    @Inject
    PersonService personService;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    MemberMapper memberMapper;

    @Inject
    EnsembleMembershipRepository membershipRepository;

    @Inject
    EventLogRepository eventLogRepository;

    @Inject
    MembershipLog membershipLog;

    @Inject
    FavoriteService favoriteService;

    @Inject
    Event<MemberErased> memberErased;

    public PaginatedResponse<Member> findMembers(final MemberFilterRequest filterRequest) {
        PaginatedEntities<MemberEntity> result = memberRepository.findPage(filterRequest, memberAccessPolicy.reader());
        return PaginatedResponse.of(
                result.data().stream().map(memberMapper::toDto).toList(), filterRequest.getPage(), result.totalCount());
    }

    /**
     * Fails with 404, as if the member didn't exist, when the caller may not see them (ADR-0021:
     * with released-only reading on, only the members of the caller's ensembles). For the logged-in
     * endpoints.
     */
    public void requireVisible(final String memberId) {
        MemberReader reader = memberAccessPolicy.reader();
        if (!reader.all() && !memberRepository.isVisible(UUID.fromString(memberId), reader)) {
            throw new EntityNotFoundException("Member", memberId);
        }
    }

    public Member getMember(final String memberId) {
        return memberMapper.toDto(find(memberId));
    }

    /** Everything stored about the member linked to {@code userId}, personal data included. */
    public OwnMemberData getOwnData(final String userId) {
        final MemberEntity entity = (userId == null
                        ? Optional.<MemberEntity>empty()
                        : memberRepository.findByUserId(userId))
                .orElseThrow(() -> new EntityNotFoundException("Member linked to the login", String.valueOf(userId)));
        final OwnMemberData data = new OwnMemberData();
        data.setMember(memberMapper.toUnredactedDto(entity));
        data.setSeats(membershipRepository.findByMember(entity).stream()
                .map(seat -> {
                    final OwnSeat own = new OwnSeat();
                    own.setEnsembleId(seat.getEnsemble().getId());
                    own.setEnsembleName(seat.getEnsemble().getName());
                    own.setVoiceLabel(seat.getVoice() != null ? seat.getVoice().getLabel() : null);
                    own.setInstrumentName(
                            seat.getInstrument() != null ? seat.getInstrument().label() : null);
                    own.setPreferredParts(List.copyOf(seat.getPreferredParts()));
                    own.setRole(seat.getRole());
                    return own;
                })
                .toList());
        final FavoriteService.Own favorites = favoriteService.own(userId);
        data.setFavorites(favorites.readable().stream()
                .map(favorite -> {
                    final OwnFavorite own = new OwnFavorite();
                    own.setSheetId(favorite.sheetId());
                    own.setTitle(favorite.title());
                    return own;
                })
                .toList());
        data.setHiddenFavorites(favorites.hidden());
        return data;
    }

    /**
     * Creates the profile of the person with {@code member.id}, or of a new person named
     * {@code member.name}. A name is never matched against existing persons: two people can share
     * one, so the caller picks the existing person explicitly.
     */
    public Member addMember(final Member member) {
        final PersonEntity person;
        if (member.getId() != null) {
            person = personRepository.require(member.getId());
            if (memberRepository.findByIdOptional(person.getId()).isPresent()) {
                throw new ConflictException("Person '" + person.getName() + "' is already a member");
            }
            applyName(person, member.getName());
        } else {
            if (member.getName() == null || member.getName().isBlank()) {
                throw new ValidationException("A new member needs a name");
            }
            person = new PersonEntity();
            applyName(person, member.getName());
            personRepository.persist(person);
        }

        final MemberEntity entity = new MemberEntity();
        entity.setPerson(person);
        applyFields(entity, member);
        memberRepository.persistAndFlush(entity);
        applyInstruments(entity, member.getInstruments());
        return memberMapper.toDto(entity);
    }

    /** Updates everything but the login link, which only the dedicated link endpoints change. */
    public void updateMember(final String memberId, final Member member) {
        final MemberEntity entity = find(memberId);
        final boolean wasFormer = entity.getMembershipStatus() == MembershipStatus.FORMER;
        applyName(entity.getPerson(), member.getName());
        applyFields(entity, member);
        final boolean isFormer = entity.getMembershipStatus() == MembershipStatus.FORMER;
        if (isFormer && !wasFormer) {
            membershipRepository
                    .ensembleIdsOf(entity)
                    .forEach(ensemble -> membershipLog.left(entity.getId(), ensemble));
        } else if (wasFormer && !isFormer) {
            membershipRepository
                    .ensembleIdsOf(entity)
                    .forEach(ensemble -> membershipLog.joined(entity.getId(), ensemble));
        }
        applyInstruments(entity, member.getInstruments());
    }

    /** A former member gets no login: leaving the band ends access (and every save would drop it). */
    public void linkUser(final String memberId, final String userId) {
        final MemberEntity entity = find(memberId);
        if (entity.getMembershipStatus() == MembershipStatus.FORMER) {
            throw new ConflictException("Member '" + entity.getPerson().getName()
                    + "' has left the band; set them active or paused before linking a login");
        }
        entity.setUserId(userId);
    }

    public void unlinkUser(final String memberId) {
        find(memberId).setUserId(null);
    }

    /**
     * Erases a member: the profile, its instruments and ensemble seats, what the event log says about
     * them joining and leaving, and (after commit) their audit history. The person stays when it is credited on a sheet, since the credit is printed on
     * the music; otherwise it goes too.
     */
    public void deleteMember(final String memberId) {
        final MemberEntity entity = find(memberId);
        final PersonEntity person = entity.getPerson();
        endLogin(entity);
        eventLogRepository.deleteAbout(MembershipLog.MEMBER, person.getId());
        membershipRepository.findByMember(entity).forEach(membershipRepository::delete);
        memberRepository.delete(entity);
        final boolean deletePerson = personService.countCredits(person) == 0;
        if (deletePerson) {
            personRepository.delete(person);
        }
        memberErased.fire(new MemberErased(person.getId(), deletePerson));
    }

    private void applyName(final PersonEntity person, final String name) {
        if (name != null && !name.isBlank()) {
            person.setName(name.trim());
        }
    }

    private void applyFields(final MemberEntity entity, final Member member) {
        final MemberContact contact = member.getContact();
        entity.setEmail(contact != null ? contact.getEmail() : null);
        entity.setMobile(contact != null ? contact.getMobile() : null);
        entity.setNotes(contact != null ? contact.getNotes() : null);
        if (member.getStatus() != null) {
            entity.setMembershipStatus(member.getStatus());
        }
        if (member.getFullArchiveAccess() != null) {
            entity.setFullArchiveAccess(member.getFullArchiveAccess());
        }
        if (entity.getMembershipStatus() == MembershipStatus.FORMER) {
            // Leaving starts the retention clock and ends access at once
            if (member.getLeftAt() != null) {
                entity.setLeftAt(member.getLeftAt());
            } else if (entity.getLeftAt() == null) {
                entity.setLeftAt(LocalDate.now());
            }
            endLogin(entity);
        } else {
            entity.setLeftAt(null);
        }
    }

    /**
     * Removes the login link of a member who leaves or is erased, and anonymises what the event log
     * recorded under that login: once the link is gone, nothing could find those entries again.
     * The login's personal favourites go too.
     */
    private void endLogin(final MemberEntity entity) {
        if (entity.getUserId() != null) {
            eventLogRepository.anonymiseUser(entity.getUserId());
            favoriteService.deleteAllOf(List.of(entity.getUserId()));
            entity.setUserId(null);
        }
    }

    private void applyInstruments(final MemberEntity entity, final List<MemberInstrument> instruments) {
        entity.getInstruments().clear();
        if (instruments == null || instruments.isEmpty()) {
            return;
        }
        for (MemberInstrument mi : instruments) {
            final InstrumentEntity instrumentEntity = instrumentRepository.require(mi.getInstrumentId());
            final MemberInstrumentEntity mie = new MemberInstrumentEntity();
            mie.setMember(entity);
            mie.setInstrument(instrumentEntity);
            mie.setPrimary(mi.isPrimary());
            entity.getInstruments().add(mie);
        }
    }

    private MemberEntity find(final String memberId) {
        return memberRepository.require(memberId);
    }

    /** Counts what still uses an instrument about to be deleted (see {@link InstrumentUses}). */
    void onInstrumentUses(@Observes final InstrumentUses uses) {
        uses.add(memberRepository.countPlaying(uses.instrumentId()), "member(s) who play it");
    }
}
