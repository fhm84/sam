import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
  DestroyRef,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { TranslationService } from '../../core/translation.service';
import { EnsemblesApiService } from '../../core/api';
import { Ensemble } from '../../model/datamodels';
import { EnsembleVoices } from './ensemble-voices';
import { EnsembleMemberships } from './ensemble-memberships';
import { EnsembleForm } from './ensemble-form';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-ensemble-detail-page',
  imports: [EnsembleVoices, EnsembleMemberships, EnsembleForm, Button, Dialog, Toolbar],
  templateUrl: './ensemble-detail-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnsembleDetailPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(EnsemblesApiService);
  private readonly messageService = inject(MessageService);

  protected readonly ensembleId = signal('');
  protected readonly ensemble = signal<Ensemble | null>(null);
  protected readonly editDialogVisible = signal(false);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.ensembleId.set(id);
    this.loadEnsemble(id);
  }

  protected goBack(): void {
    this.router.navigate(['/admin/ensembles']);
  }

  protected openEdit(): void {
    this.editDialogVisible.set(true);
  }

  protected onEditSaved(): void {
    this.editDialogVisible.set(false);
    this.messageService.add({
      severity: 'success',
      summary: this.t.t('ensembles.messages.updated'),
    });
    this.loadEnsemble(this.ensembleId());
  }

  private loadEnsemble(id: string): void {
    this.api.load(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (e) => this.ensemble.set(e),
      error: () => {},
    });
  }
}
