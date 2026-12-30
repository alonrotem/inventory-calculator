import { Component, EventEmitter, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIf } from '@angular/common';
import { NgSelectModule } from '@ng-select/ng-select';
import { ModalDialog, WorkLocation } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { AllocationReportsService } from '../../../services/allocation-reports.service';

/**
 * Sends a quota (tails) of an allocation for work: where it is sent to (an existing location, or a new name), how many tails, and the date.
 * Confirming sends the data through dialogWrapper.confirm (read `quota`); the caller saves it.
 */
@Component({
  selector: 'app-work-quota-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, NgIf, NgSelectModule, ModalContentDirective, ModalDialogComponent, NumericInputDirective],
  templateUrl: './work-quota-dialog.component.html',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: WorkQuotaDialogComponent
  }]
})
export class WorkQuotaDialogComponent implements ModalContentDirective, ModalDialog {
  @ViewChild('work_quota_dialog') dialogWrapper!: ModalDialogComponent;

  locations: WorkLocation[] = [];
  allocation_id = 0;
  /** The location name: an existing one, or a new one typed by the user. */
  location_name: string | null = null;
  tails_sent: number | null = null;
  sent_date = '';
  max = 0;
  attemptedClose = false;
  tails_options: any = { minimumValue: '1', decimalPlaces: 0, emptyInputBehavior: 'null' };

  editedObject = null;
  close: EventEmitter<any> = new EventEmitter<any>();

  constructor(private translation: TranslationService, private reportsService: AllocationReportsService) { }

  open(options: { allocation_id: number, max_tails: number }) {
    this.allocation_id = options.allocation_id;
    this.max = Math.max(0, Math.floor(Number(options.max_tails) || 0));
    this.tails_options = { minimumValue: '1', maximumValue: String(this.max), decimalPlaces: 0, emptyInputBehavior: 'null' };
    this.location_name = null;
    this.tails_sent = null;
    const now = new Date();
    this.sent_date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    this.reportsService.getLocations().subscribe({ next: locations => this.locations = locations, error: () => { } });
    this.dialogWrapper.modalTitle = this.translation.t('customers:bank.quota.title');
    this.dialogWrapper.btnSaveText = this.translation.t('customers:bank.quota.send');
    this.dialogWrapper.btnCancelText = this.translation.t('common:actions.cancel');
    this.attemptedClose = false;
    this.dialogWrapper.open();
  }

  get location_ok(): boolean { return !!this.location_name && this.location_name.trim().length > 0; }
  get tails_ok(): boolean { return this.tails_sent !== null && Number.isInteger(this.tails_sent) && this.tails_sent > 0 && this.tails_sent <= this.max; }
  get date_ok(): boolean { return !!this.sent_date; }
  get is_valid(): boolean { return this.location_ok && this.tails_ok && this.date_ok; }

  /** What the user confirmed. */
  get quota() {
    const name = (this.location_name ?? '').trim();
    return {
      allocation_id: this.allocation_id,
      location_id: this.locations.find(l => l.name.toLowerCase() === name.toLowerCase())?.id ?? 0,
      location_name: name,
      tails_sent: this.tails_sent ?? 0,
      sent_date: this.sent_date
    };
  }

  onOpen(): void { this.attemptedClose = false; }

  beforeClose(reason: DialogClosingReason): Boolean {
    if (reason == DialogClosingReason.cancel) {
      return true;
    }
    this.attemptedClose = true;
    return this.is_valid;
  }
}
