package de.halbmann.sam.business.myparts;

import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetWithMyParts;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.FavoriteService;
import de.halbmann.sam.business.sheets.controller.InstrumentationMapper;
import de.halbmann.sam.business.sheets.controller.SheetMusicMapper;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.core.entity.PaginatedEntities;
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
    SheetMusicMapper sheetMusicMapper;

    @Inject
    InstrumentationMapper instrumentationMapper;

    @Inject
    FavoriteService favoriteService;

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

        List<SheetWithMyParts> items = result.data().stream()
                .map(sheet -> {
                    SheetMusic sheetDto = sheetMusicMapper.toDto(sheet);
                    List<Instrumentation> myInstrs = sheet.getInstrumentations().stream()
                            .filter(i -> i.getInstrument() != null
                                    && instrumentIdSet.contains(
                                            i.getInstrument().getId()))
                            .map(instrumentationMapper::toDto)
                            .toList();
                    return new SheetWithMyParts(sheetDto, myInstrs);
                })
                .toList();
        favoriteService.mark(items);
        sheetAccessPolicy.limitParts(items);

        PaginatedResponse<SheetWithMyParts> response = new PaginatedResponse<>();
        response.setData(items);
        response.setPage(filter.getPage());
        response.setSize(items.size());
        response.setTotalCount(result.totalCount());
        return response;
    }

    private PaginatedResponse<SheetWithMyParts> emptyResponse(PaginationRequest filter) {
        PaginatedResponse<SheetWithMyParts> response = new PaginatedResponse<>();
        response.setData(List.of());
        response.setPage(filter.getPage());
        response.setSize(0);
        response.setTotalCount(0);
        return response;
    }
}
