import { saveDownload } from '../../shared/utils/download.utils';
import { Component, OnChanges, SimpleChanges, ChangeDetectionStrategy, output, input } from '@angular/core';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { DocumentHandler } from './document-handler';
import { Attachment, Instrumentation } from '../../model/datamodels';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

export interface DocToggleEvent {
  instrId: string;
  docId: string;
  selected: boolean;
}

export interface DocsLoadedEvent {
  instrId: string;
  docs: Attachment[];
}

@Component({
  selector: 'app-instrumentation-documents',
  imports: [Button, Tooltip, Checkbox, FormsModule, TranslatePipe],
  templateUrl: './instrumentation-documents.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './instrumentation-documents.scss',
})
export class InstrumentationDocuments extends DocumentHandler implements OnChanges {
  readonly sheetId = input.required<string>();
  readonly instrumentation = input.required<Instrumentation>();
  readonly selectedIds = input(new Set<string>());

  readonly docsLoaded = output<DocsLoadedEvent>();
  readonly docToggle = output<DocToggleEvent>();
  readonly relinkRequested = output<Attachment>();
  readonly alsoLinkRequested = output<Attachment>();

  protected override getDocumentBasePath(): string {
    return this.documentsApi.forInstrumentations(this.sheetId(), this.instrumentation().id!);
  }

  ngOnChanges(changes: SimpleChanges): void {
    const instrumentation = this.instrumentation();
    if ((changes['sheetId'] || changes['instrumentation']) && this.sheetId() && instrumentation?.id) {
      // Attachments are already included in the instrumentation list response — no extra HTTP call needed.
      const docs = instrumentation.attachments ?? [];
      this.documents.set(docs);
      this.docsLoaded.emit({ instrId: instrumentation.id!, docs });
    }
  }

  protected override loadDocuments(): void {
    const basePath = this.getDocumentBasePath();
    if (!basePath) return;
    this.documentsLoading.set(true);
    this.documentsApi.list(basePath).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        const docs = res.data ?? [];
        this.documents.set(docs);
        this.documentsLoading.set(false);
        this.docsLoaded.emit({ instrId: this.instrumentation().id!, docs });
      },
      error: () => {
        this.documentsLoading.set(false);
      },
    });
  }

  protected isSelected(doc: Attachment): boolean {
    return this.selectedIds().has(doc.id!);
  }

  protected toggleDoc(doc: Attachment): void {
    this.docToggle.emit({
      instrId: this.instrumentation().id!,
      docId: doc.id!,
      selected: !this.isSelected(doc),
    });
  }

  protected downloadAttachment(doc: Attachment): void {
    this.documentsApi.download(this.getDocumentBasePath(), doc.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, doc.displayName ?? 'download'),
      });
  }
}
