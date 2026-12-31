package de.halbmann.sam.api.boundary;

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
import jakarta.validation.Valid;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.util.List;
import java.util.UUID;

/**
 * RESTful API for managing ensemble definitions. An ensemble describes a target instrumentation
 * (e.g. "Brass Quintet") against which sheet music completeness can be evaluated.
 */
@Path("ensembles")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public interface EnsemblesResource {

    /**
     * Finds ensembles based on the provided filter criteria.
     *
     * @param filterRequest pagination and filter parameters
     * @return a paginated response containing matching ensembles
     */
    @GET
    PaginatedResponse<Ensemble> findEnsembles(@BeanParam EnsembleFilterRequest filterRequest);

    /**
     * Creates a new ensemble.
     *
     * @param ensemble the ensemble data
     * @return the created ensemble with generated ID
     */
    @POST
    Ensemble add(@Valid CreateEnsemble ensemble);

    /**
     * Loads a specific ensemble by its ID, including all voices and their options.
     *
     * @param ensembleId the ID of the ensemble
     * @return the ensemble with the specified ID
     */
    @GET
    @Path("{ensembleId}")
    Ensemble load(@PathParam("ensembleId") String ensembleId);

    /**
     * Updates an existing ensemble's name and description.
     *
     * @param ensembleId the ID of the ensemble to update
     * @param ensemble the updated ensemble data
     */
    @PUT
    @Path("{ensembleId}")
    void update(@PathParam("ensembleId") String ensembleId, Ensemble ensemble);

    /**
     * Deletes an ensemble and all its voices and options.
     *
     * @param ensembleId the ID of the ensemble to delete
     */
    @DELETE
    @Path("{ensembleId}")
    void delete(@PathParam("ensembleId") String ensembleId);

    /**
     * Provides access to the voices sub-resource for a specific ensemble.
     *
     * @param ensembleId the ID of the ensemble
     * @return the voices resource
     */
    @Path("{ensembleId}/voices")
    EnsembleVoicesResource voices(@PathParam("ensembleId") String ensembleId);

    /**
     * Provides access to the members sub-resource for a specific ensemble.
     *
     * @param ensembleId the ID of the ensemble
     * @return the members resource
     */
    @Path("{ensembleId}/members")
    EnsembleMembershipsResource members(@PathParam("ensembleId") String ensembleId);

    /**
     * Precomputes coverage for all sheets against the given ensemble and stores the results as a
     * snapshot. Subsequent calls overwrite the existing snapshot.
     *
     * @param ensembleId the ID of the ensemble
     * @return the computed snapshot status including sheet count and timestamp
     */
    @POST
    @Path("{ensembleId}/coverage/compute")
    EnsembleCoverageStatus computeCoverage(@PathParam("ensembleId") String ensembleId);

    /**
     * Returns the current coverage snapshot status for the given ensemble, or 404 if no snapshot
     * has been computed yet.
     *
     * @param ensembleId the ID of the ensemble
     * @return the snapshot status
     */
    @GET
    @Path("{ensembleId}/coverage/status")
    EnsembleCoverageStatus getCoverageStatus(@PathParam("ensembleId") String ensembleId);

    /**
     * Counts the pieces of the archive by their coverage for the ensemble. For the librarian, the
     * admin and the ensemble's conductors, like the reports below.
     *
     * @param ensembleId the ID of the ensemble
     * @return the counts, all 0 when the ensemble has no voices
     */
    @GET
    @Path("{ensembleId}/coverage/counts")
    CoverageCounts coverageCounts(@PathParam("ensembleId") String ensembleId);

    /**
     * In how many pieces each voice of the ensemble is missing, the most often missing first.
     *
     * @param ensembleId the ID of the ensemble
     * @return every voice, also those missing nowhere
     */
    @GET
    @Path("{ensembleId}/coverage/gaps")
    List<VoiceGap> coverageGaps(@PathParam("ensembleId") String ensembleId);

    /**
     * The voices worth getting parts for: those that would make the most pieces playable.
     *
     * @param ensembleId the ID of the ensemble
     * @return the best single voices, then the best pairs of voices, up to three each
     */
    @GET
    @Path("{ensembleId}/coverage/recommendations")
    List<VoiceRecommendation> coverageRecommendations(@PathParam("ensembleId") String ensembleId);

    /**
     * The pieces that lack exactly one required voice, the otherwise best covered first.
     *
     * @param ensembleId the ID of the ensemble
     * @param voiceId only the pieces that lack this voice; all of them when left out
     * @param pagination page and size; the order is fixed
     * @return the pieces with the voice each of them lacks
     */
    @GET
    @Path("{ensembleId}/coverage/near-complete")
    PaginatedResponse<NearCompleteSheet> nearCompleteSheets(
            @PathParam("ensembleId") String ensembleId,
            @QueryParam("voice") UUID voiceId,
            @BeanParam PaginationRequest pagination);
}
