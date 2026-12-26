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
  /** The form's value as it was filled or saved last, to tell what the user has changed since. */
  private unchanged: string | null = null;

  constructor() {
    // The templates read the form itself (`form.invalid`, a control's value), which isn't a signal: a
    // value set in a callback wouldn't redraw an `OnPush` view, nor the page around it that shows its
    // own Save button. In an effect, since the subclass creates its form after this constructor.
    const view = inject(ChangeDetectorRef);
    effect((onCleanup) => {
      this.unchanged ??= this.currentValue();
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
    this.unchanged = this.currentValue();
  }

  /**
   * Whether saving would change anything. Compares the values: `form.dirty` misses what a callback
   * sets (a new person) and stays set when the user takes a change back.
   */
  hasUnsavedChanges(): boolean {
    return this.unchanged !== null && this.currentValue() !== this.unchanged;
  }

  /** An empty field may be '', null or []; a person or another record is its ID. */
  private currentValue(): string {
    return JSON.stringify(this.form.getRawValue(), (_, value) => {
      if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) return undefined;
      return typeof value === 'object' && 'id' in value ? value.id : value;
    });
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
        this.unchanged = this.currentValue();
        then(result);
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }
}
