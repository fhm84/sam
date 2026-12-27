import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { ButtonGroup } from '@openng/optimus-ui/buttongroup';
import { Menu } from '@openng/optimus-ui/menu';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { finalize } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, DocumentDownload, Instrumentation } from '../../../model/datamodels';
import { asDocument, canPreview } from '../../utils/document.utils';
import { saveDownload } from '../../utils/download.utils';
import { partLabel } from '../../utils/format.utils';

/**
 * A part in a list of pieces, as a button that downloads its file. One with several files lists
 * them to choose from; one without a file is a muted label. An eye beside it asks for the preview.
 */
@Component({
  selector: 'app-part-download',
  imports: [Button, ButtonGroup, Menu, Tooltip],
  templateUrl: './part-download.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartDownload {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheetId = input.required<string>();
  /** The part with the files the user may read. */
  readonly part = input.required<Instrumentation>();
  /** A part that can stand in for the user's own: shown more weakly, with an explanation. */
  readonly standIn = input(false);

  /** The user wants to see this file: one dialog on the page serves all its parts. */
  readonly preview = output<DocumentDownload>();

  protected readonly label = computed(() => partLabel(this.part()));
  protected readonly files = computed(() =>
    [...(this.part().attachments ?? [])].sort((a, b) =>
      (a.displayName ?? '').localeCompare(b.displayName ?? '', undefined, { numeric: true }),
    ),
  );
  protected readonly fileItems = computed<MenuItem[]>(() =>
    this.files().map((file) => ({
      label: file.displayName,
      icon: 'pi pi-download',
      command: () => this.download(file),
    })),
  );
  /** Only there for a part with several files. */
  private readonly menu = viewChild<Menu>('fileMenu');
  /** The files the app can show. */
  protected readonly previews = computed(() => this.files().filter((file) => canPreview(file.mimeType)));
  protected readonly previewItems = computed<MenuItem[]>(() =>
    this.previews().map((file) => ({
      label: file.displayName,
      icon: 'pi pi-eye',
      command: () => this.preview.emit(asDocument(file)),
    })),
  );
  /** Only there for a part with several files to show. */
  private readonly previewMenu = viewChild<Menu>('previewMenu');
  protected readonly downloading = signal(false);

  protected open(event: Event): void {
    const menu = this.menu();
    if (menu) menu.toggle(event);
    else this.download(this.files()[0]);
  }

  protected openPreview(event: Event): void {
    const menu = this.previewMenu();
    if (menu) menu.toggle(event);
    else this.preview.emit(asDocument(this.previews()[0]));
  }

  private download(file: Attachment): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.documentsApi
      .download(this.documentsApi.forInstrumentations(this.sheetId(), this.part().id!), file.id!)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.downloading.set(false)),
      )
      .subscribe({
        next: (response) => saveDownload(response, file.displayName ?? 'download'),
        error: () => {},
      });
  }
}
