import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../../../core/translation.service';
import { EventLogTable } from './event-log-table';

describe('EventLogTable', () => {
  it('shows the time in the format of the chosen language, also after a switch', async () => {
    await TestBed.configureTestingModule({ imports: [EventLogTable] }).compileComponents();
    const { locale } = TestBed.inject(TranslationService);
    locale.set('de');
    const fixture = TestBed.createComponent(EventLogTable);
    fixture.componentRef.setInput('entries', [
      { id: '1', eventType: 'DOCUMENT_DOWNLOAD', occurredAt: new Date(2026, 11, 31, 13, 57) },
    ]);
    fixture.componentRef.setInput('totalCount', 1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('31.12.2026, 13:57');

    locale.set('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('31/12/2026, 13:57');
  });
});
