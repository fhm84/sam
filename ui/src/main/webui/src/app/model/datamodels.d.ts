/* tslint:disable */
/* eslint-disable */
// Generated using typescript-generator version 4.2.1 on 2026-12-26 00:11:04.

export interface AccessStatus {
    releasedOnly?: boolean;
}

export interface AntivirusStatus {
    enabled?: boolean;
    reachable?: boolean;
    signaturesFrom?: Date;
    signaturesOutdated?: boolean;
    version?: string;
}

export type StoredFilesScanState = "NONE" | "RUNNING" | "FINISHED" | "STOPPED";

export type UnscannedReason = "SCAN_INCOMPLETE" | "NO_RESULT" | "UNREADABLE";

export interface StoredFilesScan {
    state?: StoredFilesScanState;
    startedAt?: Date;
    finishedAt?: Date;
    files?: number;
    scanned?: number;
    infected?: InfectedFile[];
    unscanned?: UnscannedFile[];
}

export interface InfectedFile {
    documentId?: string;
    filename?: string;
    signature?: string;
    uses?: FileUse[];
}

export interface FileUse {
    sheetId?: string;
    collectionId?: string;
    title?: string;
    part?: string;
}

export interface UnscannedFile {
    documentId?: string;
    filename?: string;
    reason?: UnscannedReason;
}

export interface StorageIntegrityReport {
    checkedDocuments?: number;
    leftoverTempFiles?: string[];
    mismatches?: StorageIssue[];
    missingFiles?: StorageIssue[];
    orphanedFiles?: string[];
    storedFiles?: number;
}

export interface StorageIssue {
    detail?: string;
    documentId?: string;
    filename?: string;
    path?: string;
}

export interface UserDirectoryInfo {
    provider: string;
    searchable?: boolean;
}

export interface UserInfo {
    displayLabel?: string;
    email?: string;
    firstName?: string;
    id: string;
    lastName?: string;
    username: string;
}

export interface DraftTextResult {
    draftText?: string;
}

export interface SetlistSuggestions {
    items?: SuggestedSetlistItem[];
}

export interface SuggestSetlistItemsRequest {
    goal: string;
}

export interface SuggestedSetlistItem {
    composer?: string;
    rationale?: string;
    sheetId?: string;
    title?: string;
}

export interface ClassificationApplyRequest {
    arrangerId?: string;
    arrangerName?: string;
    attachmentType?: AttachmentType;
    clef?: Clef;
    composerId?: string;
    composerName?: string;
    edition?: string;
    genre?: Genre;
    instrumentId?: string;
    instrumentName?: string;
    instrumentationId?: string;
    iswc?: string;
    notationType?: NotationType;
    notes?: string;
    partLabel?: string;
    publisher?: string;
    sheetId?: string;
    subtitle?: string;
    tags?: string[];
    title?: string;
    yearOfComposition?: number;
}

export interface ClassificationApplyResult {
    attachmentId?: string;
    instrumentationId?: string;
    sheetId?: string;
}

export interface SheetClassification {
    arranger?: string;
    clef?: Clef;
    composer?: string;
    documentId?: string;
    edition?: string;
    genre?: string;
    instrumentCandidates?: InstrumentMatch[];
    instrumentName?: string;
    iswc?: string;
    matchedArrangerId?: string;
    matchedComposerId?: string;
    matchedSheetId?: string;
    matchedSheetTitle?: string;
    notationType?: NotationType;
    partLabel?: string;
    publisher?: string;
    sheetCandidates?: SheetMatch[];
    status?: ClassificationStatus;
    subtitle?: string;
    suggested?: ClassificationApplyRequest;
    title?: string;
    transposition?: string;
    uncertainFields?: ClassifiedField[];
    yearOfComposition?: number;
}

export interface CollectionInstrument {
    instrument?: Instrument;
    pieceCount?: number;
}

export interface CollectionItem {
    addedAt?: Date;
    attachment?: Attachment;
    duration?: long;
    genre?: Genre;
    id?: string;
    identifier: string;
    myInstrumentations?: Instrumentation[];
    orderNumber?: number;
    preferredPartIds?: string[];
    recentlyAdded?: boolean;
    sheetId?: string;
    standInInstrumentations?: Instrumentation[];
    style?: Style;
    subtitle?: string;
    textContent?: string;
    title?: string;
    type: CollectionItemType;
}

export interface CollectionSheet {
    duration?: long;
    genre?: Genre;
    id?: string;
    identifier: string;
    sheetId?: string;
    style?: Style;
    subtitle?: string;
    title?: string;
}

/** Several sheets to add to a collection at once, at its end. */
export interface AddSheetsRequest {
    sheetIds: string[];
}

export interface AddSheetsResult {
    added: number;
    alreadyThere: number;
}

/** What a copy of a collection doesn't take from the original. */
export interface CopyCollection {
    date?: string;
    name: string;
}

export interface CreateCollectionItem {
    duration?: long;
    identifier?: string;
    sheetId?: string;
    textContent?: string;
    type: CollectionItemType;
}

export interface CreateCollectionSheet {
    identifier: string;
    sheetId: string;
}

export interface MyCollection {
    collection?: SheetCollection;
    ensembleName?: string;
    newPieceCount?: number;
    pieceCount?: number;
    trial?: boolean;
}

export interface PartsFormat {
    experimental?: boolean;
    id: string;
    label: string;
}

export interface RunningOrder {
    changeovers?: long;
    endsAt?: string;
    entries?: RunningOrderEntry[];
    music?: long;
    piecesWithoutDuration?: number;
    startTime?: string;
    texts?: long;
}

export interface RunningOrderEntry {
    estimated?: boolean;
    itemId?: string;
    startsAt?: string;
}

export interface NextConcert {
    collection?: SheetCollection;
    duration?: long;
    endsAt?: string;
    ensembleName?: string;
    incompletePieces?: number;
    pieceCount?: number;
    piecesWithoutDuration?: number;
}

/** A concert or other event at which a piece was played, taken from a past setlist. */
export interface Performance {
    collectionId: string;
    date: string;
    ensembleName?: string;
    name: string;
    /** How often the piece was played there, e.g. 2 with an encore. */
    times: number;
    venue?: string;
}

export interface SheetCollection {
    /** Left out of lists unless asked for; set with `archive` / `unarchive`, ignored when saving. */
    archived?: boolean;
    changeover?: long;
    coverColor?: string;
    coverImageId?: string;
    date?: Date;
    description?: string;
    ensembleId?: string;
    id?: string;
    items?: CollectionItem[];
    name: string;
    startTime?: string;
    type?: CollectionType;
    venue?: string;
    visibility?: CollectionVisibility;
    visibleFrom?: Date;
    visibleUntil?: Date;
}

export interface SheetCollectionFilterRequest extends PaginationRequest {
    name?: string;
    query?: string;
    type?: CollectionType;
    /** The archived collections instead of the others. */
    archived?: boolean;
    /** Only the collections the caller may change. */
    writable?: boolean;
}

export interface Attachment {
    checksum?: string;
    displayName?: string;
    fileSize?: number;
    id?: string;
    linkedElsewhere?: boolean;
    mimeType?: string;
    type?: AttachmentType;
    uploadedAt?: Date;
}

export interface DocumentAssignment {
    attachmentType?: AttachmentType;
    documentId?: string;
    instrumentationIds?: string[];
    newInstrumentation?: CreateInstrumentation;
    sheetLevel?: boolean;
}

export interface DocumentDownload {
    checksumSha256?: string;
    filename?: string;
    id?: string;
    mimeType?: string;
    size?: number;
    uploadedAt?: Date;
}

export interface DocumentFilterRequest extends PaginationRequest {
    query?: string;
}

export interface DocumentLinkRequest {
    attachmentType?: AttachmentType;
    instrumentationId?: string;
    sheetId?: string;
}

export interface DocumentLinksRequest {
    attachmentType?: AttachmentType;
    instrumentationIds?: string[];
    sheetId?: string;
    sheetLevel?: boolean;
}

export interface DocumentUpload {
    attachment?: Attachment;
    document?: DocumentDownload;
}

export interface DocumentsAssignRequest {
    documents?: DocumentAssignment[];
    sheetId?: string;
}

export interface FileUploadRequest {
    file?: FileUpload;
    type?: AttachmentType;
}

export interface CoverageResult {
    coverageScore?: number;
    details?: VoiceCoverageDetail[];
    ensembleId?: string;
    ensembleName?: string;
    evaluatedAt?: Date;
    missingRequired?: boolean;
    missingRequiredCount?: number;
    playable?: boolean;
    sheetMusicId?: string;
    status?: CoverageStatus;
}

export interface CoverageSnapshotSummary {
    computedAt?: Date;
    coverageScore?: number;
    details?: VoiceCoverageDetail[];
    missingRequired?: boolean;
    status?: CoverageStatus;
}

export interface CreateEnsemble {
    description?: string;
    name: string;
}

export interface CreateEnsembleMembership {
    activeUntil?: Date;
    instrumentId?: string;
    memberId: string;
    preferredParts?: number[];
    role?: EnsembleRole;
    voiceId?: string;
}

export interface CreateEnsembleVoice {
    label: string;
    maxCount?: number;
    minCount?: number;
    required?: boolean;
    targetCount?: number;
    weight?: number;
}

export interface Ensemble {
    description?: string;
    id?: string;
    name: string;
    trialCollectionId?: string;
    voices?: EnsembleVoice[];
}

export interface ActivityEntry {
    count?: number;
    day?: Date;
    ensembleId?: string;
    ensembleName?: string;
    entityId?: string;
    name?: string;
    type?: ActivityType;
}

export interface InboxStats {
    newSheets?: number;
    partsWithoutLocation?: number;
    unassignedDocuments?: number;
}

export interface CoverageCounts {
    complete?: number;
    incomplete?: number;
    playable?: number;
    total?: number;
}

export interface NearCompleteSheet {
    arranger?: string;
    composer?: string;
    sheetId?: string;
    title?: string;
    voiceId?: string;
    voiceLabel?: string;
}

export interface VoiceGap {
    missingCount?: number;
    onlyGapCount?: number;
    required?: boolean;
    voiceId?: string;
    voiceLabel?: string;
    withoutOptions?: boolean;
}

export interface VoiceRecommendation {
    playableCount?: number;
    voices?: Voice[];
}

export interface Voice {
    voiceId?: string;
    voiceLabel?: string;
}

export interface EnsembleCoverageStatus {
    computedAt?: Date;
    sheetCount?: number;
}

export interface EnsembleFilterRequest extends PaginationRequest {
    name?: string;
}

export interface EnsembleMembership {
    activeUntil?: Date;
    id?: string;
    instrumentId?: string;
    instrumentName?: string;
    member: Member;
    preferredParts?: number[];
    role?: EnsembleRole;
    voiceId?: string;
    voiceLabel?: string;
}

export interface EnsembleVoice {
    id?: string;
    label: string;
    maxCount?: number;
    minCount?: number;
    options?: VoiceOption[];
    required?: boolean;
    targetCount?: number;
    weight?: number;
}

export interface VoiceCoverageDetail {
    effectiveCount?: number;
    matches?: VoiceMatch[];
    minCount?: number;
    missingRequired?: boolean;
    present?: boolean;
    required?: boolean;
    score?: number;
    targetCount?: number;
    voiceId?: string;
    voiceLabel?: string;
    weight?: number;
    withoutOptions?: boolean;
}

export interface VoiceMatch {
    condition?: PhysicalCondition;
    instrument?: string;
    notationFactor?: number;
    optionType?: VoiceOptionType;
    partId?: string;
    partLabel?: string;
    substituteFactor?: number;
}

export interface EventLogEntry {
    entityId?: string;
    entityType?: string;
    eventType?: EventType;
    id?: string;
    metadata?: { [index: string]: any };
    occurredAt?: Date;
    shareTokenId?: string;
    userId?: string;
    username?: string;
}

export interface EventLogFilterRequest extends PaginationRequest {
    entityType?: string;
    eventTypes?: EventType[];
    shareTokenId?: string;
    userId?: string;
}

export interface CreateInstrument {
    aliases?: string[];
    catalogPosition?: number;
    catalogSection?: string;
    defaultClef?: Clef;
    displayName?: string;
    family?: InstrumentFamily;
    id: string;
    name: string;
    transposition?: InstrumentTransposing;
}

export interface CreateVoiceOption {
    factor?: number;
    instrumentId: string;
    type?: VoiceOptionType;
}

export interface Instrument {
    aliases?: string[];
    catalogPosition?: number;
    catalogSection?: string;
    defaultClef?: Clef;
    displayName?: string;
    family?: InstrumentFamily;
    id?: string;
    name: string;
    transposition?: InstrumentTransposing;
}

export interface InstrumentFilterRequest extends PaginationRequest {
    name?: string;
    transposition?: InstrumentTransposing;
}

export interface InstrumentMatch {
    displayName?: string;
    id?: string;
    name?: string;
    score?: number;
    transposition?: string;
}

export interface VoiceOption {
    factor?: number;
    id?: string;
    instrumentId: string;
    type?: VoiceOptionType;
}

export interface Member {
    contact?: MemberContact;
    fullArchiveAccess?: boolean;
    id?: string;
    instruments?: MemberInstrument[];
    lastInviteSentAt?: Date;
    leftAt?: Date;
    name: string;
    onboarding?: OnboardingState;
    status?: MembershipStatus;
    userId?: string;
}

export interface MemberContact {
    email?: string;
    mobile?: string;
    notes?: string;
}

export interface MemberFilterRequest extends PaginationRequest {
    name?: string;
    status?: MembershipStatus;
}

export interface MemberInstrument {
    instrumentId?: string;
    instrumentName?: string;
    primary?: boolean;
}

export interface MyAccess {
    activeSeat?: boolean;
    conductorOf?: string[];
    ownInstrumentIds?: string[];
    standInInstrumentIds?: string[];
    wholeArchive?: boolean;
}

export interface OwnFavorite {
    sheetId?: string;
    title?: string;
}

export interface OwnMemberData {
    favorites?: OwnFavorite[];
    hiddenFavorites?: number;
    member?: Member;
    seats?: OwnSeat[];
}

export interface OwnSeat {
    ensembleId?: string;
    ensembleName?: string;
    instrumentName?: string;
    preferredParts?: number[];
    role?: EnsembleRole;
    voiceLabel?: string;
}

export interface Person {
    birthYear?: number;
    deathYear?: number;
    id?: string;
    ipi?: string;
    name: string;
}

export interface PersonCredit {
    role?: CreditRole;
    sheetId?: string;
    subtitle?: string;
    title?: string;
}

export interface PersonFilterRequest extends PaginationRequest {
    name?: string;
}

export interface PersonMatch {
    id?: string;
    name?: string;
    score?: number;
}

export interface ErrorResponse {
    code?: ErrorCode;
    error?: string;
    message?: string;
    status?: number;
    subject?: string;
}

export interface PaginatedResponse<T> {
    data?: T[];
    page?: number;
    size?: number;
    totalCount?: number;
}

export interface PaginationRequest {
    page?: number;
    size?: number;
    sortBy?: string[];
    sortOrder?: SortOrder;
}

export interface SearchResultMetrics {
    composerSimilarity?: number;
    finalRank?: number;
    ftsRank?: number;
    phoneticMatch?: boolean;
    titleSimilarity?: number;
}

export interface CreateShareRequest {
    expiresAt?: Date;
    instrumentIds?: string[];
    resourceId: string;
    resourceType: ShareType;
}

export interface PublicShareCollectionItem {
    composerName?: string;
    instrumentations?: PublicShareInstrumentationItem[];
    sheetId?: string;
    subtitle?: string;
    title?: string;
}

export interface PublicShareInfo {
    attachments?: Attachment[];
    collectionName?: string;
    collectionType?: CollectionType;
    composerName?: string;
    expired?: boolean;
    expiresAt?: Date;
    instrumentName?: string;
    instrumentNames?: string[];
    instrumentations?: PublicShareInstrumentationItem[];
    partLabel?: string;
    sheetTitle?: string;
    sheets?: PublicShareCollectionItem[];
    tokenId?: string;
    type?: ShareType;
}

export interface PublicShareInstrumentationItem {
    hasAttachments?: boolean;
    id?: string;
    instrumentName?: string;
    partLabel?: string;
}

export interface ShareResponse {
    createdAt?: Date;
    creatorName?: string;
    expiresAt?: Date;
    id?: string;
    instrumentIds?: string[];
    instrumentNames?: string[];
    resourceId?: string;
    resourceLabel?: string;
    resourceType?: ShareType;
    revoked?: boolean;
}

export interface BatchDownloadRequest {
    baseName?: string;
    format?: DownloadFormat;
    ids?: string[];
}

export interface Booklet {
    description?: string;
    id?: string;
    name: string;
    sheets?: CollectionSheet[];
}

export interface BookletFilterRequest extends PaginationRequest {
    name?: string;
    query?: string;
}

export interface CreateInstrumentation {
    clef?: Clef;
    instrumentId: string;
    notationType?: NotationType;
    notes?: string;
    pages?: string;
    partLabel?: string;
    physicalCondition?: PhysicalCondition;
    physicalLocation?: string;
}

export interface CreateSheetMusic {
    additionalNotes?: string;
    arrangementPublisher?: string;
    arrangementRightsUntil?: number;
    arranger?: Person;
    collectionId?: string;
    composer?: Person;
    copyright?: string;
    difficultyLevel?: short;
    duration?: long;
    edition?: string;
    gemaReportable?: GemaReportable;
    gemaWorkNumber?: string;
    genre?: Genre;
    iswc?: string;
    originalBy?: string;
    publisher?: string;
    publisherIpi?: string;
    rating?: number;
    rightsStatus?: RightsStatus;
    source?: string;
    style?: Style;
    subtitle?: string;
    tags?: string[];
    tempo?: number;
    title: string;
    tonality?: Tonality;
    yearOfComposition?: number;
}

export interface DifficultyJsonbAdapter extends JsonbAdapter<short, number> {
}

export interface DurationJsonbAdapter extends JsonbAdapter<long, string> {
}

export interface ExploreShelves {
    bigFinishes?: SheetMusicSearchResult[];
    crowdPleasers?: SheetMusicSearchResult[];
    hiddenGems?: SheetMusicSearchResult[];
    needsAttention?: SheetMusicSearchResult[];
    quickFillers?: SheetMusicSearchResult[];
    recentlyAdded?: SheetMusicSearchResult[];
    tagCloud?: TagCount[];
}

export interface PartSuggestions {
    basis: PartSuggestionBasis;
    parts: PartSuggestion[];
    sheetCount?: number;
}

export interface PartSuggestion {
    clef?: Clef;
    instrument: Instrument;
    partLabel?: string;
    section: ScoreSection;
    usual: boolean;
}

export interface Instrumentation {
    attachments?: Attachment[];
    clef?: Clef;
    id?: string;
    instrument: Instrument;
    notationType?: NotationType;
    notes?: string;
    pages?: string;
    partLabel?: string;
    physicalCondition?: PhysicalCondition;
    physicalLocation?: string;
}

export interface SheetEnrichment {
    suggestedAdditionalNotes?: string;
    suggestedDifficultyLevel?: number;
    suggestedStyle?: Style;
    suggestedTags?: string[];
    suggestedYearOfComposition?: number;
}

export interface SheetFilterRequest extends PaginationRequest {
    composer?: string;
    coverageStatuses?: CoverageStatus[];
    difficulties?: string[];
    durationMax?: number;
    durationMin?: number;
    ensemble?: string;
    favorite?: boolean;
    genre?: string;
    hasIssues?: boolean;
    notPlayedSince?: string;
    partCounts?: string[];
    query?: string;
    tagMatch?: "ANY" | "ALL";
    tags?: string[];
    title?: string;
    titleStartsWith?: string;
}

export interface SheetMusic {
    additionalNotes?: string;
    arrangementPublisher?: string;
    arrangementRightsUntil?: number;
    arranger?: Person;
    attachments?: Attachment[];
    composer?: Person;
    copyright?: string;
    difficultyLevel?: short;
    duration?: long;
    edition?: string;
    favorite?: boolean;
    gemaReportable?: GemaReportable;
    gemaWorkNumber?: string;
    genre?: Genre;
    id?: string;
    instrumentations?: Instrumentation[];
    iswc?: string;
    originalBy?: string;
    publisher?: string;
    publisherIpi?: string;
    rating?: number;
    rightsStatus?: RightsStatus;
    source?: string;
    style?: Style;
    subtitle?: string;
    tags?: string[];
    tempo?: number;
    title: string;
    tonality?: Tonality;
    yearOfComposition?: number;
}

export interface SheetMatch {
    arranger?: string;
    composer?: string;
    id?: string;
    score?: number;
    title?: string;
}

export interface SheetMusicSearchResult extends SheetMusic {
    coverage?: CoverageSnapshotSummary;
    lastPlayed?: Date;
    metrics?: SearchResultMetrics;
}

export interface SheetWithMyParts extends SheetMusicSearchResult {
    myInstrumentations?: Instrumentation[];
    preferredPartIds?: string[];
}

export interface TagCount {
    count?: number;
    tag?: string;
}

export interface FileUpload extends FilePart {
    headers?: any;
}

export interface FilePart {
}

export interface JsonbAdapter<Original, Adapted> {
}

export type ClassificationStatus = "PENDING" | "CLASSIFIED" | "REJECTED";

export type ClassifiedField = 'TITLE' | 'SUBTITLE' | 'PUBLISHER' | 'COMPOSER' | 'ARRANGER' | 'GENRE' | 'YEAR_OF_COMPOSITION' | 'EDITION' | 'INSTRUMENT' | 'PART_LABEL';

export type CollectionItemType = "SHEET" | "TEXT";

export type CollectionType = "FOLDER" | "SETLIST";

export type CollectionVisibility = "WHOLE_ENSEMBLE" | "ADMINS_ONLY" | "PRIVATE";

export type AttachmentType = "FULL_SCORE" | "PART" | "COVER" | "LYRICS" | "MIDI" | "AUDIO" | "ANNOTATIONS" | "IMAGE" | "ANALYSIS" | "TRANSCRIPTION" | "EXTERNAL_LINK" | "MUSIC_XML" | "PROGRAM_NOTE" | "OTHER" | "UNSPECIFIED";

export type CoverageStatus = "COMPLETE" | "PLAYABLE" | "INCOMPLETE";

export type EnsembleRole = "MEMBER" | "GUEST" | "SUBSTITUTE" | "CONDUCTOR";

export type ActivityType = "SHEETS_ADDED" | "DOCUMENTS_CLASSIFIED" | "MEMBERS_JOINED" | "MEMBERS_LEFT";

export type ErrorCode = "INFECTED_FILE" | "SCAN_UNAVAILABLE" | "SCAN_INCOMPLETE";

export type EventType = "DOCUMENT_DOWNLOAD" | "DOCUMENT_BATCH_DOWNLOAD" | "SHEET_EXPORT" | "COLLECTION_EXPORT" | "COLLECTION_TOC_GENERATED" | "GEMA_SETLIST_GENERATED" | "DOCUMENT_CLASSIFIED" | "DOCUMENT_CLASSIFICATION_APPLIED" | "SHARE_CREATED" | "SHARE_ACCESSED" | "SHARE_REVOKED" | "SETLIST_AI_SUGGESTION_GENERATED" | "SETLIST_AI_TEXT_DRAFTED" | "MEMBER_JOINED" | "MEMBER_LEFT" | "UPLOAD_INFECTED";

export type Clef = "TREBLE" | "ALTO" | "TENOR" | "BASS";

export type InstrumentFamily = "BRASS" | "WOODWIND" | "STRING" | "PERCUSSION" | "KEYBOARD" | "VOICE" | "OTHER";

export type InstrumentTransposing = "C" | "Db" | "D" | "Eb" | "F" | "G" | "A" | "Ab" | "Bb";

export type ScoreSection = "SCORE" | "WOODWIND" | "BRASS" | "PERCUSSION" | "KEYBOARD" | "STRING" | "VOICE" | "OTHER";

export type PartSuggestionBasis = "PUBLISHER" | "ARCHIVE" | "SHEET" | "ENSEMBLE";

export type VoiceOptionType = "PRIMARY" | "ALTERNATE" | "FALLBACK";

export type MembershipStatus = "ACTIVE" | "PAUSED" | "FORMER";

export type OnboardingState = "NONE" | "INVITED" | "LINKED";

export type CreditRole = "COMPOSER" | "ARRANGER";

export type SortOrder = "ASC" | "DESC";

export type ShareType = "INSTRUMENTATION" | "COLLECTION" | "SHEET";

export type DownloadFormat = "ZIP" | "MERGED_PDF";

export type ExportFormat = "ZIP" | "JSON" | "CSV";

export type GemaReportable = "UNKNOWN" | "YES" | "NO";

export type Genre = "MARCH" | "MARCHING_SHOW" | "CONCERT_WORK" | "OVERTURE" | "SUITE" | "SYMPHONY" | "FANTASY" | "VARIATIONS" | "DANCE" | "WALTZ" | "POLKA" | "FOLK_SONG" | "HYMN_CHORALE" | "FILM_MUSIC" | "SHOW_MUSIC" | "POP_ROCK" | "JAZZ" | "LATIN" | "CHRISTMAS" | "SACRED" | "SOLO_WITH_BAND";

export type NotationType = "STANDARD" | "TABLATURE" | "PERCUSSION" | "LEAD_SHEET" | "GRAPHIC";

export type PhysicalCondition = "GOOD" | "WORN" | "DAMAGED" | "LOST";

export type RightsStatus = "UNKNOWN" | "PUBLIC_DOMAIN" | "LICENSED" | "PERMITTED_ARCHIVE" | "RESTRICTED" | "NO_DIGITALIZATION";

export type Style = "CLASSICAL" | "ROMANTIC" | "MODERN" | "CONTEMPORARY" | "POP" | "ROCK" | "FUNK" | "SWING" | "LATIN" | "TRADITIONAL" | "FOLKLORISTIC" | "EXPERIMENTAL";

export type Tonality = "C_MAJOR" | "G_MAJOR" | "D_MAJOR" | "A_MAJOR" | "E_MAJOR" | "B_MAJOR" | "F_SHARP_MAJOR" | "C_SHARP_MAJOR" | "F_MAJOR" | "B_FLAT_MAJOR" | "E_FLAT_MAJOR" | "A_FLAT_MAJOR" | "D_FLAT_MAJOR" | "G_FLAT_MAJOR" | "C_FLAT_MAJOR" | "A_MINOR" | "E_MINOR" | "B_MINOR" | "F_SHARP_MINOR" | "C_SHARP_MINOR" | "G_SHARP_MINOR" | "D_SHARP_MINOR" | "A_SHARP_MINOR" | "D_MINOR" | "G_MINOR" | "C_MINOR" | "F_MINOR" | "B_FLAT_MINOR" | "E_FLAT_MINOR" | "A_FLAT_MINOR" | "ATONAL";
