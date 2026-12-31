package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.EnsembleMembershipsResource;
import de.halbmann.sam.api.boundary.EnsembleVoicesResource;
import de.halbmann.sam.api.boundary.EnsemblesResource;
import de.halbmann.sam.api.entity.ensembles.CoverageCounts;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.Ensemble;
import de.halbmann.sam.api.entity.ensembles.EnsembleCoverageStatus;
import de.halbmann.sam.api.entity.ensembles.EnsembleFilterRequest;
import de.halbmann.sam.api.entity.ensembles.NearCompleteSheet;
import de.halbmann.sam.api.entity.ensembles.VoiceGap;
import de.halbmann.sam.api.entity.ensembles.VoiceRecommendation;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.ensembles.controller.CoverageReportService;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import io.quarkus.security.ForbiddenException;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.container.ResourceContext;
import jakarta.ws.rs.core.Context;
import java.util.List;
import java.util.UUID;

@Authenticated
@RequestScoped
public class EnsemblesResourceImpl implements EnsemblesResource {

    @Context
    ResourceContext resourceContext;

    @Inject
    AccessContext access;

    @Inject
    EnsembleService ensembleService;

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    @Inject
    CoverageReportService coverageReportService;

    @Override
    public PaginatedResponse<Ensemble> findEnsembles(final EnsembleFilterRequest filterRequest) {
        return ensembleService.findEnsembles(filterRequest);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public Ensemble add(final CreateEnsemble ensemble) {
        return ensembleService.addEnsemble(ensemble);
    }

    @Override
    public Ensemble load(final String ensembleId) {
        return ensembleService.getEnsemble(ensembleId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void update(final String ensembleId, final Ensemble ensemble) {
        ensembleService.updateEnsemble(ensembleId, ensemble);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void delete(final String ensembleId) {
        ensembleService.deleteEnsemble(ensembleId);
    }

    @Override
    public EnsembleVoicesResource voices(final String ensembleId) {
        return resourceContext.getResource(EnsembleVoicesResourceImpl.class);
    }

    @Override
    public EnsembleMembershipsResource members(final String ensembleId) {
        return resourceContext.getResource(EnsembleMembershipsResourceImpl.class);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public EnsembleCoverageStatus computeCoverage(final String ensembleId) {
        requireManaged(ensembleId);
        return coverageSnapshotService.compute(ensembleId);
    }

    @Override
    public EnsembleCoverageStatus getCoverageStatus(final String ensembleId) {
        return coverageSnapshotService
                .getStatus(ensembleId)
                .orElseThrow(() -> new NotFoundException("No coverage snapshot found for ensemble " + ensembleId));
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public CoverageCounts coverageCounts(final String ensembleId) {
        requireManaged(ensembleId);
        return coverageReportService.counts(ensembleId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public List<VoiceGap> coverageGaps(final String ensembleId) {
        requireManaged(ensembleId);
        return coverageReportService.gaps(ensembleId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public List<VoiceRecommendation> coverageRecommendations(final String ensembleId) {
        requireManaged(ensembleId);
        return coverageReportService.recommendations(ensembleId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public PaginatedResponse<NearCompleteSheet> nearCompleteSheets(
            final String ensembleId, final UUID voiceId, final PaginationRequest pagination) {
        requireManaged(ensembleId);
        return coverageReportService.nearComplete(ensembleId, voiceId, pagination);
    }

    private void requireManaged(final String ensembleId) {
        if (!access.managesEnsemble(UUID.fromString(ensembleId))) {
            throw new ForbiddenException("Only ensembles you conduct");
        }
    }
}
