package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.assistant.SetlistSuggestions;
import de.halbmann.sam.api.entity.assistant.SuggestSetlistItemsRequest;
import de.halbmann.sam.api.entity.collections.CollectionInstrument;
import de.halbmann.sam.api.entity.collections.CopyCollection;
import de.halbmann.sam.api.entity.collections.PartsFormat;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.collections.SheetCollectionFilterRequest;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.sheets.ExportFormat;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;

/**
 * REST API for managing sheet music collections (setlists, songbooks, etc.). Supports CRUD
 * operations, PDF table-of-contents generation, GEMA setlist export, and bulk ZIP/JSON/CSV export.
 * The {@code items} sub-resource manages the ordered entries within each collection.
 */
@Path("sheet-collections")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public interface SheetCollectionsResource {

    /**
     * Returns a paginated list of sheet collections matching the given filter criteria.
     *
     * @param filterRequest pagination and filter parameters
     * @return paginated list of matching collections
     */
    @GET
    PaginatedResponse<SheetCollection> findSheetCollections(@BeanParam SheetCollectionFilterRequest filterRequest);

    /**
     * Creates a new sheet collection.
     *
     * @param sheetCollection the collection to create
     * @return the persisted collection including its generated ID
     */
    @POST
    SheetCollection add(SheetCollection sheetCollection);

    /**
     * Loads a single collection by its ID.
     *
     * @param collectionId the collection ID
     * @return the collection
     */
    @GET
    @Path("{collectionId}")
    SheetCollection load(@PathParam("collectionId") String collectionId);

    /**
     * Updates an existing collection.
     *
     * @param collectionId   the collection ID
     * @param sheetCollection the updated collection data
     */
    @PUT
    @Path("{collectionId}")
    void update(@PathParam("collectionId") String collectionId, SheetCollection sheetCollection);

    /**
     * Deletes a collection by its ID.
     *
     * @param collectionId the collection ID
     */
    @DELETE
    @Path("{collectionId}")
    void delete(@PathParam("collectionId") String collectionId);

    /**
     * Copies a collection with its details, pieces and texts, e.g. to play the same programme on
     * another day. The copy belongs to the caller and is not released; a copied draft is a draft.
     *
     * @param collectionId the collection ID
     * @param copy         the copy's name and date
     * @return the copy
     */
    @POST
    @Path("{collectionId}/copy")
    SheetCollection copy(@PathParam("collectionId") String collectionId, @Valid @NotNull CopyCollection copy);

    /**
     * Archives a collection: lists leave it out unless asked for archived ones. Nothing else changes,
     * least of all who may see it. Fails with 409 for an ensemble's collection for trying out pieces.
     *
     * @param collectionId the collection ID
     */
    @POST
    @Path("{collectionId}/archive")
    void archive(@PathParam("collectionId") String collectionId);

    /**
     * Brings an archived collection back into the lists.
     *
     * @param collectionId the collection ID
     */
    @DELETE
    @Path("{collectionId}/archive")
    void unarchive(@PathParam("collectionId") String collectionId);

    /**
     * When each item of the collection comes up and when it ends, from its start time, the pieces'
     * lengths and the text items' minutes. Always over all items, in their order.
     *
     * @param collectionId the collection ID; 404 when the caller can't see it
     * @return the running order; without a start time only the total lengths
     */
    @GET
    @Path("{collectionId}/running-order")
    RunningOrder runningOrder(@PathParam("collectionId") String collectionId);

    /**
     * Generates a PDF table-of-contents document for the given collection.
     *
     * @param collectionId      the collection ID
     * @param includeTextItems  whether to render free-text blocks in the TOC; defaults to {@code true}
     * @return the generated PDF as a download response
     */
    @GET
    @Path("{collectionId}/toc")
    @Produces("application/pdf")
    Response generateToc(
            @PathParam("collectionId") String collectionId,
            @QueryParam("includeTextItems") @DefaultValue("true") boolean includeTextItems);

    /**
     * Generates a GEMA setlist Excel file for the given collection.
     *
     * @param collectionId the collection ID
     * @return the generated xlsx file as a download response
     */
    @GET
    @Path("{collectionId}/gema-setlist")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    Response generateGemaSetlist(@PathParam("collectionId") String collectionId);

    /**
     * Generates the {@link #generateGemaSetlist GEMA setlists} of all concerts within a period, in one
     * ZIP: past setlists with pieces, drafts left out, archived ones included.
     *
     * @param from       the first day, like {@code 2026-01-01}
     * @param to         the last day; 400 when it is before {@code from}, or when either is missing
     * @param ensembleId only this ensemble's concerts; optional
     * @return the ZIP with a workbook per concert, named after its date and name; or 204 without a concert
     */
    @GET
    @Path("gema-setlists")
    @Produces(MediaType.WILDCARD)
    Response generateGemaSetlists(
            @QueryParam("from") String from, @QueryParam("to") String to, @QueryParam("ensemble") String ensembleId);

    /**
     * Exports a collection as a downloadable file.
     *
     * <ul>
     *   <li>{@code ZIP} (default) — collection.json + per-sheet folders with metadata and attachments</li>
     *   <li>{@code JSON} — collection metadata (including sheet list) as a JSON download</li>
     *   <li>{@code CSV} — one row per sheet with metadata fields as a CSV download</li>
     * </ul>
     *
     * @param collectionId          the ID of the collection to export
     * @param format                the export format (ZIP, JSON, CSV); defaults to ZIP
     * @param includeTextItems      whether to include free-text items; defaults to true (ignored for ZIP)
     * @param includeTextAttachments whether to include programme-note attachments from text blocks in
     *                              the ZIP {@code Programmnotizen/} folder; defaults to false (ZIP only)
     * @return the exported file as a download response
     */
    @GET
    @Path("{collectionId}/export")
    @Produces(MediaType.WILDCARD)
    Response export(
            @PathParam("collectionId") String collectionId,
            @QueryParam("format") @DefaultValue("ZIP") ExportFormat format,
            @QueryParam("includeTextItems") @DefaultValue("true") boolean includeTextItems,
            @QueryParam("includeTextAttachments") @DefaultValue("false") boolean includeTextAttachments);

    /**
     * The caller's parts across the collection's pieces, in setlist order: the files of their own
     * instruments' parts, with {@code standIn} also the parts that can stand in for theirs. Where a
     * piece has several parts for an instrument, those the caller's seat prefers, if it prefers any.
     * Only what the caller reads (ADR-0021).
     *
     * @param collectionId the collection ID; 404 when the caller can't see it
     * @param allOwnParts  whether to include all parts of the caller's own instruments, not only the
     *                     preferred ones; defaults to {@code false}
     * @param standIn      whether to include the stand-in parts (alternate and fallback instruments
     *                     of the caller's voices); defaults to {@code false}
     * @param format       the id of one of the {@link #partsFormats() formats}, {@code ZIP} by default;
     *                     400 for an unknown one. Parts that don't fit the format come as the ZIP
     * @return the download, with the id of the format it came in as the {@code Parts-Format} header; or 204 when none of the caller's parts has a file
     */
    @GET
    @Path("{collectionId}/my-parts")
    @Produces(MediaType.WILDCARD)
    Response downloadMyParts(
            @PathParam("collectionId") String collectionId,
            @QueryParam("allOwnParts") @DefaultValue("false") boolean allOwnParts,
            @QueryParam("standIn") @DefaultValue("false") boolean standIn,
            @QueryParam("format") @DefaultValue("ZIP") String format);

    /**
     * The formats {@link #downloadMyParts} offers, the same for every collection: ZIP and merged PDF
     * first, then those for sheet music apps by name.
     *
     * @return the formats
     */
    @GET
    @Path("parts-formats")
    List<PartsFormat> partsFormats();

    /**
     * The instruments with parts in the collection's pieces, by label, each with the number of pieces
     * it has parts in — the choice for a share link limited to instruments.
     *
     * @param collectionId the collection ID
     * @return the instruments with their piece counts
     */
    @GET
    @Path("{collectionId}/instruments")
    List<CollectionInstrument> instruments(@PathParam("collectionId") String collectionId);

    /**
     * Provides access to the items sub-resource for the given collection.
     *
     * @param collectionId the collection ID
     * @return the items sub-resource
     */
    @Path("{collectionId}/items")
    CollectionItemsResource items(@PathParam("collectionId") String collectionId);

    /**
     * AI setlist assistant: suggests real repertoire pieces for this collection based on a
     * free-text goal. Requires the collection to have an ensemble assigned. Suggestions only ever
     * reference sheets already in the archive — the assistant never invents pieces.
     *
     * @param collectionId the collection ID
     * @param request      the free-text goal/constraints
     * @return ranked suggestions with rationale
     */
    @POST
    @Path("{collectionId}/ai/suggest-items")
    SetlistSuggestions suggestItems(
            @PathParam("collectionId") String collectionId, @Valid SuggestSetlistItemsRequest request);
}
