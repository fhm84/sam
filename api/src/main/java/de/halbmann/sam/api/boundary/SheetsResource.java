package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.collections.Performance;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Set;

/**
 * RESTful API for managing sheet music resources. Provides operations to find, add, load, update,
 * and delete sheet music.
 */
@Path("sheets")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public interface SheetsResource {

    /**
     * Finds sheets based on the provided filter request.
     *
     * @param filterRequest the filter criteria for searching sheets
     * @return a paginated response containing the list of sheet music
     */
    @GET
    PaginatedResponse<SheetMusicSearchResult> findSheets(@BeanParam SheetFilterRequest filterRequest);

    /**
     * Adds a new sheet music entry.
     *
     * @param sheetMusic the sheet music to add
     * @return the added sheet music
     */
    @POST
    SheetMusic add(@Valid CreateSheetMusic sheetMusic);

    /**
     * Loads a specific sheet music by its ID.
     *
     * @param sheetId the ID of the sheet music to load
     * @return the sheet music with the specified ID
     */
    @GET
    @Path("{sheetId}")
    SheetMusic load(@PathParam("sheetId") String sheetId);

    /**
     * Updates an existing sheet music entry.
     *
     * @param sheetId    the ID of the sheet music to update
     * @param sheetMusic the updated sheet music data
     */
    @PUT
    @Path("{sheetId}")
    void update(@PathParam("sheetId") String sheetId, SheetMusic sheetMusic);

    /**
     * Deletes a specific sheet music by its ID.
     *
     * @param sheetId the ID of the sheet music to delete
     */
    @DELETE
    @Path("{sheetId}")
    void delete(@PathParam("sheetId") String sheetId);

    /**
     * Add one or more tags to a sheet music entity.
     */
    @POST
    @Path("{sheetId}/tags")
    void addTags(@PathParam("sheetId") String sheetId, Set<String> newTags);

    /**
     * Remove one or more tags from a sheet music entity.
     */
    @DELETE
    @Path("{sheetId}/tags")
    void removeTag(@PathParam("sheetId") String sheetId, Set<String> tagsToRemove);

    /**
     * Favorite the sheet music.
     *
     * @param sheetId the ID of the sheet music
     */
    @POST
    @Path("{sheetId}/favorite")
    void favorite(@PathParam("sheetId") String sheetId);

    /**
     * Unfavorite the sheet music.
     *
     * @param sheetId the ID of the sheet music
     */
    @DELETE
    @Path("{sheetId}/favorite")
    void unfavorite(@PathParam("sheetId") String sheetId);

    /**
     * Returns curated discovery shelves (quick fillers, big finishes, recently added, tag cloud)
     * for the Sheets Overview's Explore view.
     *
     * @param ensembleId optional ensemble context; when set, coverage snapshots are attached
     * @return the explore shelves
     */
    @GET
    @Path("explore")
    ExploreShelves getExploreShelves(@QueryParam("ensemble") String ensembleId);

    /**
     * Returns a single random sheet for the Explore view's "surprise pick".
     *
     * @param ensembleId optional ensemble context; when set, a coverage snapshot is attached
     * @return 200 with the picked sheet, or 204 if the archive has no sheets yet
     */
    @GET
    @Path("explore/surprise")
    Response getSurprisePick(@QueryParam("ensemble") String ensembleId);

    /**
     * Exports several sheets into one file: a ZIP with a folder per sheet, or their metadata as CSV or
     * JSON. Sheets the caller doesn't read are left out, like unknown IDs.
     *
     * @param request the sheets and the format
     * @return the file, or 204 when no sheet is left
     */
    @POST
    @Path("bulk-export")
    @Produces(MediaType.WILDCARD)
    Response bulkExport(@Valid @NotNull SheetsExportRequest request);

    /**
     * Returns the tags of the sheets the caller reads, most used first, to choose a tag filter from.
     *
     * @return the tags, each with its number of sheets
     */
    @GET
    @Path("tags")
    List<TagCount> getTags();

    /**
     * Returns all distinct genre values used across sheet music.
     *
     * @return a sorted list of genre strings
     */
    @GET
    @Path("genres")
    List<String> getGenres();

    /**
     * Returns all distinct first letters of sheet music titles, optionally filtered by genre.
     *
     * @param genre optional genre to restrict the letter set
     * @return a sorted list of single uppercase letters
     */
    @GET
    @Path("letters")
    List<String> getAvailableLetters(@QueryParam("genre") String genre);

    /**
     * Returns all collections that contain the given sheet music.
     *
     * @param sheetId the ID of the sheet music
     * @param paginationRequest pagination parameters
     * @return paginated list of collections containing this sheet
     */
    @GET
    @Path("{sheetId}/collections")
    PaginatedResponse<SheetCollection> getCollections(
            @PathParam("sheetId") String sheetId, @BeanParam PaginationRequest paginationRequest);

    /**
     * When and where the piece was played: the past setlists with it that the caller may see, drafts
     * left out.
     *
     * @param sheetId the ID of the sheet music
     * @return the performances, the latest first
     */
    @GET
    @Path("{sheetId}/performances")
    List<Performance> performances(@PathParam("sheetId") String sheetId);

    /**
     * Provides access to the instrumentations resource for a specific sheet music.
     *
     * @param sheetId the ID of the sheet music
     * @return the instrumentations resource
     */
    @Path("{sheetId}/instrumentations")
    InstrumentationsResource instrumentations(@PathParam("sheetId") String sheetId);

    /**
     * Provides access to the documents resource for a speciic sheet music.
     *
     * @param sheetId the ID of the sheet music
     * @return the documents resource
     */
    @Path("{sheetId}/documents")
    DocumentsResource documents(@PathParam("sheetId") String sheetId);

    /**
     * Evaluates how well a sheet music's instrumentations cover the ensembles.
     *
     * @param sheetId    the ID of the sheet music
     * @param ensembleId only this ensemble; all of them when omitted
     * @return one result with per-voice breakdown for each ensemble, the best covered first; none for
     *     an ensemble without voices
     */
    @GET
    @Path("{sheetId}/coverage")
    List<CoverageResult> coverage(@PathParam("sheetId") String sheetId, @QueryParam("ensemble") String ensembleId);

    /**
     * Runs AI-powered data enrichment on an existing sheet music entry and returns suggestions
     * for missing or complementary metadata (tags, style, difficulty, notes, year).
     *
     * @param sheetId the ID of the sheet music to enrich
     * @return enrichment suggestions for user review
     */
    @POST
    @Path("{sheetId}/enrich")
    SheetEnrichment enrich(@PathParam("sheetId") String sheetId);

    /**
     * Exports a sheet music entry as a downloadable file.
     *
     * <ul>
     *   <li>{@code ZIP} (default) — metadata JSON + all attachment files in a ZIP archive</li>
     *   <li>{@code JSON} — sheet metadata as a JSON download</li>
     *   <li>{@code CSV} — sheet metadata as a single-row CSV download</li>
     * </ul>
     *
     * @param sheetId the ID of the sheet music to export
     * @param format  the export format (ZIP, JSON, CSV); defaults to ZIP
     * @return the exported file as a download response
     */
    @GET
    @Path("{sheetId}/export")
    @Produces(MediaType.WILDCARD)
    Response export(
            @PathParam("sheetId") String sheetId, @QueryParam("format") @DefaultValue("ZIP") ExportFormat format);
}
