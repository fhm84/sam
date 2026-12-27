import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, model, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MenuItem, PrimeTemplate } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Panel } from '@openng/optimus-ui/panel';
import { TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, AttachmentType, DownloadFormat, Instrumentation, SheetMusic } from '../../../model/datamodels';
import { RowActions } from '../../../shared/components/row-actions/row-actions';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { saveDownload } from '../../../shared/utils/download.utils';
import { DocumentUploadQueue } from '../../../core/document-upload-queue';
import { PartFiles } from '../part-files/part-files';
import { TakeOverParts } from '../take-over-parts/take-over-parts';
import { DocsLoadedEvent, DocToggleEvent, InstrumentationDocuments } from '../instrumentation-documents';

const NO_DOCS: Attachment[] = [];

/** A document of a part, for the page's "move" and "also link to" dialogs. */
export interface PartDocument {
  doc: Attachment;
  instrId: string;
}

/** The icon for a document type, in the parts table's badges and its "select all" buttons. */
export function attachmentTypeIcon(type: AttachmentType): string {
  switch (type) {
    case 'PART':
      return 'pi pi-file';
    case 'FULL_SCORE':
      return 'pi pi-book';
    case 'AUDIO':
      return 'pi pi-volume-up';
    case 'MIDI':
      return 'pi pi-play';
    case 'ANNOTATIONS':
      return 'pi pi-pencil';
    case 'IMAGE':
    case 'COVER':
      return 'pi pi-image';
    case 'EXTERNAL_LINK':
      return 'pi pi-link';
    case 'MUSIC_XML':
      return 'pi pi-code';
    case 'LYRICS':
      return 'pi pi-align-left';
    case 'ANALYSIS':
      return 'pi pi-chart-bar';
    default:
      return 'pi pi-paperclip';
  }
}

/** A file name from the sheet's title, without the characters file systems refuse. */
export function batchFileName(title: string): string {
  return title
    .replace(/[/\\:*?"<>|]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_') || 'documents';
}

/**
 * The sheet's parts: the table with each part's documents (expand a row), the user's own parts
 * marked, "only my parts", and a toolbar to download or merge the selected documents. In the
 * drawer (`compact`) it shows its buttons above the table, on the page in a panel header. Adding,
 * editing, sharing and deleting a part, and moving a document, are the page's dialogs; after
 * them the page loads the parts again, which resets the expanded rows and the selection.
 */
@Component({
  selector: 'app-sheet-parts',
  imports: [NgTemplateOutlet, TableModule, PrimeTemplate, Panel, Button, Tag, Tooltip, RowActions, TranslatePipe, InstrumentationDocuments, PartFiles, TakeOverParts],
  templateUrl: './sheet-parts.html',
  styleUrl: './sheet-parts.scss',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetParts {
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheet = input.required<SheetMusic>();
  readonly parts = input<Instrumentation[]>([]);
  readonly loading = input(false);
  /** The documents of the sheet itself: scans among them can still go to a part. */
  readonly sheetDocs = input<Attachment[]>([]);
  /** The drawer's layout: buttons above the table, clef in the expanded row. */
  readonly compact = input(false);
  /**
   * "Only my parts": own and stand-in parts only. The page holds it, so it stays when the drawer
   * moves on to the next sheet.
   */
  readonly onlyMine = model(false);

  readonly add = output<void>();
  readonly addSeveral = output<void>();
  /** Parts were taken over: the page loads them again. */
  readonly added = output<void>();
  /** Files of the sheet itself went to its parts: the page loads both lists again. */
  readonly filesAssigned = output<void>();
  readonly edit = output<Instrumentation>();
  readonly share = output<Instrumentation>();
  readonly remove = output<Instrumentation>();
  readonly relink = output<PartDocument>();
  readonly alsoLink = output<PartDocument>();

  /**
   * Taking over parts, in place of the table. Open from the start for a sheet without any, so that a
   * new one goes on from its form to its parts.
   */
  protected readonly takingOver = linkedSignal<boolean, boolean>({
    source: () => !this.compact() && !this.loading() && this.parts().length === 0 && this.auth.canWrite(),
    computation: (empty) => empty,
  });

  /** Highlight own parts and offer "only mine" only to users who play an instrument somewhere. */
  protected readonly hasOwnParts = this.myAccess.hasOwnParts;
  protected readonly shown = computed(() => {
    const parts = this.missingOnly() ? this.missing() : this.parts();
    return this.onlyMine() && this.hasOwnParts() ? parts.filter((i) => this.partKind(i) !== null) : parts;
  });

  /** The parts without a file, for who may add one. */
  private readonly missing = computed(() => this.parts().filter((i) => !this.docsByPart().get(i.id!)?.length));
  protected readonly missingCount = computed(() => this.missing().length);
  /** Says "missing" only once other parts have a file: an archive on paper lacks nothing. */
  protected readonly marksMissing = computed(
    () => !this.compact() && this.auth.canWrite() && this.missingCount() < this.parts().length,
  );
  protected readonly onlyMissing = signal(false);
  /** Off again by itself when the last file is there. */
  protected readonly missingOnly = computed(() => this.onlyMissing() && this.marksMissing() && this.missingCount() > 0);

  /** Expanded rows; the table adds and removes keys in this object itself. */
  protected readonly expandedRows = linkedSignal<Instrumentation[], Record<string, boolean>>({
    source: this.parts,
    computation: () => ({}),
  });

  /** Loaded documents per part: those that came with the parts, then what an expanded row loads. */
  private readonly docsByPart = linkedSignal<Instrumentation[], Map<string, Attachment[]>>({
    source: this.parts,
    computation: (parts) => new Map(parts.filter((i) => i.id).map((i) => [i.id!, i.attachments ?? []])),
  });

  /** The loaded documents of the parts the table shows ("only my parts" hides the others). */
  private readonly shownDocs = computed(() => {
    const shown = new Set(this.shown().map((i) => i.id!));
    return new Map([...this.docsByPart()].filter(([instrId]) => shown.has(instrId)));
  });

  /** Selected documents per part. */
  private readonly selectedDocs = linkedSignal<Instrumentation[], Map<string, Set<string>>>({
    source: this.parts,
    computation: () => new Map(),
  });

  /** All selected documents of the shown parts. */
  protected readonly allSelectedDocs = computed(() => {
    const result: PartDocument[] = [];
    for (const [instrId, docIds] of this.selectedDocs()) {
      for (const doc of this.shownDocs().get(instrId) ?? []) {
        if (docIds.has(doc.id!)) result.push({ doc, instrId });
      }
    }
    return result;
  });

  /** Every selected document is a PDF, so they can be merged into one. */
  protected readonly allSelectedArePdf = computed(() => {
    const selected = this.allSelectedDocs();
    return selected.length > 0 && selected.every(({ doc }) => doc.mimeType === 'application/pdf');
  });

  /** The document types among the shown parts' loaded documents, for "select all". */
  protected readonly availableTypes = computed(() => {
    const types = new Set<AttachmentType>();
    for (const docs of this.shownDocs().values()) {
      for (const doc of docs) {
        if (doc.type) types.add(doc.type);
      }
    }
    return [...types];
  });

  protected readonly attachmentTypeIcon = attachmentTypeIcon;

  /** Whether a part is for the user's own instrument, one that can stand in for it, or neither. */
  protected partKind(instr: Instrumentation): 'own' | 'standIn' | null {
    return this.myAccess.partKind(instr.instrument?.id);
  }

  protected rowMenuItems(instr: Instrumentation): MenuItem[] {
    return [
      { label: this.t.t('sheets.instrumentations.edit'), icon: 'pi pi-pencil', command: () => this.edit.emit(instr) },
      { label: this.t.t('shares.tooltip'), icon: 'pi pi-share-alt', command: () => this.share.emit(instr) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.remove.emit(instr) },
    ];
  }

  constructor() {
    // Here and not in the part's row, which may be closed by now
    inject(DocumentUploadQueue)
      .finished.pipe(takeUntilDestroyed())
      .subscribe((basePath) => this.reloadUploadedPart(basePath));
  }

  private reloadUploadedPart(basePath: string): void {
    const part = this.parts().find((p) => this.documentsApi.forInstrumentations(this.sheet().id!, p.id!) === basePath);
    if (!part) return;
    this.documentsApi
      .list(basePath)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (res) => this.onDocsLoaded({ instrId: part.id!, docs: res.data ?? [] }) });
  }

  protected onTakenOver(): void {
    this.takingOver.set(false);
    this.added.emit();
  }

  protected onDocsLoaded(event: DocsLoadedEvent): void {
    this.docsByPart.update((m) => new Map(m).set(event.instrId, event.docs));
  }

  protected onToggleDoc(event: DocToggleEvent): void {
    this.selectedDocs.update((m) => {
      const next = new Map(m);
      const ids = new Set(next.get(event.instrId) ?? []);
      if (event.selected) ids.add(event.docId);
      else ids.delete(event.docId);
      next.set(event.instrId, ids);
      return next;
    });
  }

  protected getSelectedIdsForInstr(instrId: string): Set<string> {
    return this.selectedDocs().get(instrId) ?? new Set();
  }

  protected instrDocs(instrId: string): Attachment[] {
    return this.docsByPart().get(instrId) ?? NO_DOCS;
  }

  protected instrDocCount(instrId: string): number {
    return this.docsByPart().get(instrId)?.length ?? 0;
  }

  protected instrDocBadges(instrId: string): { icon: string; type: AttachmentType; count: number }[] {
    const counts = new Map<AttachmentType, number>();
    for (const doc of this.docsByPart().get(instrId) ?? []) {
      const type = (doc.type ?? 'UNSPECIFIED') as AttachmentType;
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return [...counts.entries()].map(([type, count]) => ({ icon: attachmentTypeIcon(type), type, count }));
  }

  protected selectAllByType(type: AttachmentType): void {
    this.selectedDocs.update((m) => {
      const next = new Map(m);
      for (const [instrId, docs] of this.shownDocs()) {
        const matching = docs.filter((d) => d.type === type).map((d) => d.id!);
        if (matching.length > 0) {
          const existing = new Set(next.get(instrId) ?? []);
          for (const id of matching) existing.add(id);
          next.set(instrId, existing);
        }
      }
      return next;
    });
  }

  /** Turns "only my parts" on or off; files of parts it hides leave the selection. */
  protected toggleOnlyMine(): void {
    this.onlyMine.update((on) => !on);
    const shown = new Set(this.shown().map((i) => i.id!));
    this.selectedDocs.update((m) => new Map([...m].filter(([instrId]) => shown.has(instrId))));
  }

  protected clearSelection(): void {
    this.selectedDocs.set(new Map());
  }

  protected downloadSelected(): void {
    this.download('ZIP');
  }

  protected mergePdfSelected(): void {
    this.download('MERGED_PDF');
  }

  private download(format: DownloadFormat): void {
    const ids = this.allSelectedDocs().map(({ doc }) => doc.id!);
    const baseName = batchFileName(this.sheet().title ?? 'documents');
    const filename = format === 'MERGED_PDF' ? `${baseName}.pdf` : `${baseName}.zip`;
    this.documentsApi
      .downloadBatchByIds(ids, format, baseName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (response) => saveDownload(response, filename) });
  }
}
