import { Component, ViewChild } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { CuttingReportRow } from '../../../../types';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { AllocationReportsService } from '../../../services/allocation-reports.service';
import { ToastService } from '../../../services/toast.service';

/** A simple list of the baby cutting reports of an allocation: the latest end date first. */
@Component({
  selector: 'app-cutting-reports-list-dialog',
  standalone: true,
  imports: [TranslatePipe, NgIf, NgFor, ModalDialogComponent],
  templateUrl: './cutting-reports-list-dialog.component.html'
})
export class CuttingReportsListDialogComponent {
  @ViewChild('reports_dialog') dialogWrapper!: ModalDialogComponent;

  reports: CuttingReportRow[] = [];
  loading = false;

  constructor(private translation: TranslationService, private reportsService: AllocationReportsService, private toastService: ToastService) { }

  open(allocation_id: number) {
    this.reports = [];
    this.loading = true;
    this.dialogWrapper.modalTitle = this.translation.t('customers:bank.report.reports_title') + ' #' + allocation_id;
    this.reportsService.getReports(allocation_id).subscribe({
      next: reports => { this.reports = reports; this.loading = false; },
      error: error => {
        this.loading = false;
        this.toastService.showError(error?.error?.message || this.translation.t('common:shared.error'));
      }
    });
    this.dialogWrapper.open();
  }

  /** The date of a 'YYYY-MM-DD HH:MM:SS' value (the time is shown only when it is not midnight). */
  show(value: string | null): string {
    if (!value) {
      return '';
    }
    const [date, time] = value.split(' ');
    return time && !time.startsWith('00:00') ? `${date} ${time.slice(0, 5)}` : date;
  }
}
