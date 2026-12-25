import { ChangeDetectorRef, DestroyRef, Directive, effect, inject, OnChanges, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { Observable } from 'rxjs';
import { TranslationService } from '../../core/translation.service';

@Directive()
export abstract class BaseForm<TEntity, TSaved = void> implements OnChanges {
  protected readonly t = inject(TranslationService);
  protected readonly destroyRef = inject(DestroyRef);

  readonly saved = output<TSaved>();
  readonly cancelled = output<void>();

  readonly saving = signal(false);

  constructor() {
    // The templates read the form itself (`form.invalid`, a control's value), which isn't a signal: a
    // value set in a callback wouldn't redraw an `OnPush` view, nor the page around it that shows its
    // own Save button. In an effect, since the subclass creates its form after this constructor.
    const view = inject(ChangeDetectorRef);
    effect((onCleanup) => {
      const events = this.form.events.subscribe(() => view.markForCheck());
      onCleanup(() => events.unsubscribe());
    });
  }

  abstract form: FormGroup;
  abstract getEntity(): TEntity | null;
  abstract patchFormValues(entity: TEntity): void;
  abstract buildSaveRequest(): Observable<TSaved>;

  get isEdit(): boolean {
    return this.getEntity() !== null;
  }

  ngOnChanges(): void {
    const entity = this.getEntity();
    if (entity) {
      this.patchFormValues(entity);
    } else {
      this.resetForm();
    }
  }

  protected resetForm(): void {
    this.form.reset();
  }

  submit(): void {
    this.onSave();
  }

  /** Saves a valid form; `then` gets the result, by default for whoever listens to `saved`. */
  protected onSave(then: (result: TSaved) => void = (result) => this.saved.emit(result)): void {
    if (this.form.invalid) return;

    this.saving.set(true);
    this.buildSaveRequest().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        then(result);
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }
}
