import { ChangeDetectionStrategy, Component, input, Signal } from '@angular/core';
import { ProgressBar } from '@openng/optimus-ui/progressbar';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** A file on its way to the server, or waiting for its turn. */
export interface ActiveUpload {
  filename: string;
  /** Percent sent. */
  progress: Signal<number>;
}

/** The files being uploaded, each with its progress; nothing while there are none. */
@Component({
  selector: 'app-upload-progress',
  imports: [ProgressBar, TranslatePipe],
  template: `
    @if (uploads().length > 0) {
      <div class="flex flex-col gap-[0.4rem] pt-2 border-t border-[var(--p-surface-border)]">
        <span class="text-xs font-semibold text-[var(--sam-text-muted)] uppercase tracking-[0.05em]">{{ 'uploads.activeUploads' | translate }}</span>
        @for (upload of uploads(); track upload) {
          <div class="flex items-center gap-3">
            <span class="basis-40 min-w-0 text-[0.875rem] whitespace-nowrap overflow-hidden text-ellipsis">{{ upload.filename }}</span>
            <p-progressbar [value]="upload.progress()" [showValue]="false" [style]="{ height: '0.4rem' }" class="flex-1" />
            <span class="min-w-12 text-right text-[0.875rem] text-[var(--sam-text-muted)]">{{ upload.progress() }}%</span>
          </div>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UploadProgressList {
  readonly uploads = input.required<readonly ActiveUpload[]>();
}
