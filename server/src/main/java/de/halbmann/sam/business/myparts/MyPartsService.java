package de.halbmann.sam.business.myparts;

import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetWithMyParts;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.InstrumentationMapper;
import de.halbmann.sam.business.sheets.controller.PreferredParts;
import de.halbmann.sam.business.sheets.controller.SheetMusicMapper;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@ApplicationScoped
@Transactional
public class MyPartsService {

    @Inject
    MemberRepository memberRepository;

    @Inject
    EnsembleMembershipRepository membershipRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    AccessContext access;

    @Inject
    SheetMusicMapper sheetMusicMapper;

    @Inject
    InstrumentationMapper instrumentationMapper;

    @Inject
    SheetService sheetService;

    public PaginatedResponse<SheetWithMyParts> getMyParts(String userId, PaginationRequest filter) {
        if (userId == null) {
            return emptyResponse(filter);
        }

        Optional<MemberEntity> memberOpt = memberRepository.findByUserId(userId);
        if (memberOpt.isEmpty()) {
            return emptyResponse(filter);
        }

        MemberEntity member = memberOpt.get();

        // Substitutes and guests: only their active seats' instruments, so ended seats' sheets
        // (whose parts they no longer read) neither show nor count
        SheetReader reader = sheetAccessPolicy.reader();
        Set<String> instrumentIdSet = reader.readablePartInstruments(membershipRepository.instrumentIdsOf(member));

        if (instrumentIdSet.isEmpty()) {
            return emptyResponse(filter);
        }

        PaginatedEntities<SheetMusicEntity> result = sheetRepository.findSheetsForInstruments(
                List.copyOf(instrumentIdSet), reader, filter.getPage(), filter.getSize());

        // The list isn't one ensemble's, so every active seat has a say
        List<PreferredParts.Preference> preferences = access.partPreferences(null);

        List<SheetWithMyParts> items = result.data().stream()
                .map(sheet -> {
                    SheetMusic sheetDto = sheetMusicMapper.toDto(sheet);
                    List<InstrumentationEntity> myParts = sheet.getInstrumentations().stream()
                            .filter(i -> instrumentIdSet.contains(i.instrumentId()))
                            // 1st, 2nd, 3rd part, as everywhere else, not in the order they were added
                            .sorted(InstrumentationEntity.ORDER)
                            .toList();
                    List<Instrumentation> myInstrs = myParts.stream()
                            .map(instrumentationMapper::toDto)
                            // Only the documents the caller reads (no full score for substitutes)
                            .map(reader::limit)
                            .toList();
                    return new SheetWithMyParts(sheetDto, myInstrs, PreferredParts.preferredIds(myParts, preferences));
                })
                .toList();
        sheetService.forCaller(items);

        return PaginatedResponse.of(items, filter.getPage(), result.totalCount());
    }

    private PaginatedResponse<SheetWithMyParts> emptyResponse(PaginationRequest filter) {
        return PaginatedResponse.of(List.of(), filter.getPage(), 0);
    }
}
