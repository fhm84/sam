package de.halbmann.sam.business.myparts;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetWithMyParts;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.InstrumentationMapper;
import de.halbmann.sam.business.sheets.controller.SheetMusicMapper;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class MyPartsServiceTest {

    @Mock
    MemberRepository memberRepository;

    @Mock
    EnsembleMembershipRepository membershipRepository;

    @Mock
    SheetRepository sheetRepository;

    @Mock
    SheetMusicMapper sheetMusicMapper;

    @Mock
    InstrumentationMapper instrumentationMapper;

    @Mock
    SheetService sheetService;

    @Mock
    SheetAccessPolicy sheetAccessPolicy;

    @Mock
    AccessContext access;

    @InjectMocks
    MyPartsService service;

    @BeforeEach
    void wholeArchive() {
        org.mockito.Mockito.lenient().when(sheetAccessPolicy.reader()).thenReturn(SheetReader.WHOLE_ARCHIVE);
    }

    // ── null userId ────────────────────────────────────────────────────────

    @Test
    void nullUserId_returnsEmpty_withoutRepoAccess() {
        PaginationRequest filter = new PaginationRequest();

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts(null, filter);

        assertEquals(0, result.getData().size());
        assertEquals(0L, result.getTotalCount());
        verifyNoInteractions(memberRepository, membershipRepository, sheetRepository);
    }

    // ── no linked member ─────────────────────────────────────────────────

    @Test
    void noLinkedMember_returnsEmpty() {
        when(memberRepository.findByUserId("user-1")).thenReturn(Optional.empty());
        PaginationRequest filter = new PaginationRequest();

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts("user-1", filter);

        assertEquals(0, result.getData().size());
        verifyNoInteractions(membershipRepository, sheetRepository);
    }

    // ── conductor-only member (no instrument) ────────────────────────────

    @Test
    void conductorOnly_noInstrument_returnsEmpty() {
        MemberEntity member = member("user-2");
        when(memberRepository.findByUserId("user-2")).thenReturn(Optional.of(member));

        // Only a seat without an instrument: no instrument ids
        when(membershipRepository.instrumentIdsOf(member)).thenReturn(List.of());
        PaginationRequest filter = new PaginationRequest();

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts("user-2", filter);

        assertEquals(0, result.getData().size());
        verifyNoInteractions(sheetRepository);
    }

    // ── matching instrumentations are included; non-matching are filtered ──

    @Test
    void matchingInstruments_returnsSheetWithFilteredInstrumentations() {
        MemberEntity member = member("user-3");
        when(memberRepository.findByUserId("user-3")).thenReturn(Optional.of(member));

        InstrumentEntity trumpet = instrument("trumpet-bb");
        InstrumentEntity trombone = instrument("trombone");

        when(membershipRepository.instrumentIdsOf(member)).thenReturn(List.of("trumpet-bb"));

        InstrumentationEntity matchingPart = new InstrumentationEntity();
        matchingPart.setInstrument(trumpet);

        InstrumentationEntity nonMatchingPart = new InstrumentationEntity();
        nonMatchingPart.setInstrument(trombone);

        SheetMusicEntity sheet = new SheetMusicEntity();
        sheet.getInstrumentations().add(matchingPart);
        sheet.getInstrumentations().add(nonMatchingPart);

        PaginationRequest filter = new PaginationRequest();
        when(sheetRepository.findSheetsForInstruments(List.of("trumpet-bb"), SheetReader.WHOLE_ARCHIVE, 0, 10))
                .thenReturn(new PaginatedEntities<>(List.of(sheet), 1L));

        SheetMusic sheetDto = new SheetMusic();
        when(sheetMusicMapper.toDto(sheet)).thenReturn(sheetDto);

        Instrumentation instrDto = new Instrumentation();
        when(instrumentationMapper.toDto(matchingPart)).thenReturn(instrDto);

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts("user-3", filter);

        assertEquals(1, result.getData().size());
        assertEquals(1L, result.getTotalCount());
        SheetWithMyParts item = result.getData().get(0);
        assertEquals(1, item.getMyInstrumentations().size());
        assertSame(instrDto, item.getMyInstrumentations().get(0));
        verify(instrumentationMapper, never()).toDto(nonMatchingPart);
    }

    // ── member doubling two instruments — both parts returned ────────────

    @Test
    void doubling_bothInstrumentsIncluded() {
        MemberEntity member = member("user-4");
        when(memberRepository.findByUserId("user-4")).thenReturn(Optional.of(member));

        InstrumentEntity trumpet = instrument("trumpet-bb");
        InstrumentEntity flugelhorn = instrument("flugelhorn");

        when(membershipRepository.instrumentIdsOf(member)).thenReturn(List.of("trumpet-bb", "flugelhorn"));

        InstrumentationEntity trumpetPart = new InstrumentationEntity();
        trumpetPart.setInstrument(trumpet);

        InstrumentationEntity flugelhornPart = new InstrumentationEntity();
        flugelhornPart.setInstrument(flugelhorn);

        SheetMusicEntity sheet = new SheetMusicEntity();
        sheet.getInstrumentations().add(trumpetPart);
        sheet.getInstrumentations().add(flugelhornPart);

        PaginationRequest filter = new PaginationRequest();
        when(sheetRepository.findSheetsForInstruments(
                        argThat(ids -> ids.size() == 2 && ids.contains("trumpet-bb") && ids.contains("flugelhorn")),
                        eq(SheetReader.WHOLE_ARCHIVE),
                        eq(0),
                        eq(10)))
                .thenReturn(new PaginatedEntities<>(List.of(sheet), 1L));

        SheetMusic sheetDto = new SheetMusic();
        when(sheetMusicMapper.toDto(sheet)).thenReturn(sheetDto);
        when(instrumentationMapper.toDto(trumpetPart)).thenReturn(new Instrumentation());
        when(instrumentationMapper.toDto(flugelhornPart)).thenReturn(new Instrumentation());

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts("user-4", filter);

        assertEquals(1, result.getData().size());
        assertEquals(2, result.getData().get(0).getMyInstrumentations().size());
    }

    // ── parts in their usual order, not the order they were added in ─────

    @Test
    void parts_inPartOrder() {
        MemberEntity member = member("user-5");
        when(memberRepository.findByUserId("user-5")).thenReturn(Optional.of(member));
        when(membershipRepository.instrumentIdsOf(member)).thenReturn(List.of("tenorhorn-bb"));

        InstrumentEntity tenorhorn = instrument("tenorhorn-bb");
        SheetMusicEntity sheet = new SheetMusicEntity();
        for (String label : List.of("2.", "3.", "1.")) {
            InstrumentationEntity part = new InstrumentationEntity();
            part.setInstrument(tenorhorn);
            part.setPartLabel(label);
            sheet.getInstrumentations().add(part);
        }
        when(sheetRepository.findSheetsForInstruments(List.of("tenorhorn-bb"), SheetReader.WHOLE_ARCHIVE, 0, 10))
                .thenReturn(new PaginatedEntities<>(List.of(sheet), 1L));
        when(sheetMusicMapper.toDto(sheet)).thenReturn(new SheetMusic());
        when(instrumentationMapper.toDto(any())).thenAnswer(call -> {
            Instrumentation dto = new Instrumentation();
            dto.setPartLabel(call.<InstrumentationEntity>getArgument(0).getPartLabel());
            return dto;
        });

        PaginatedResponse<SheetWithMyParts> result = service.getMyParts("user-5", new PaginationRequest());

        assertEquals(
                List.of("1.", "2.", "3."),
                result.getData().get(0).getMyInstrumentations().stream()
                        .map(Instrumentation::getPartLabel)
                        .toList());
    }

    // ── helpers ────────────────────────────────────────────────────────────

    private MemberEntity member(String userId) {
        MemberEntity m = new MemberEntity();
        m.setUserId(userId);
        return m;
    }

    private InstrumentEntity instrument(String id) {
        InstrumentEntity i = new InstrumentEntity();
        i.setId(id);
        i.setName(id);
        return i;
    }
}
