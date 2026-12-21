import { Component, ElementRef, EventEmitter, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe, NgIf } from '@angular/common';
import { AutocompleteLibModule } from 'angular-ng-autocomplete';
import { CuttingReport, Employee, ModalDialog } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { AllocationReportsService } from '../../../services/allocation-reports.service';

/**
 * The baby cutting report: asked after the babies of an allocation were edited. Besides the dates and the employee, it has what is known
 * (customer code, purchase, allocation, quantity), the number of babies that were cut, and how many tails are left in the allocation.
 * Confirming sends the report through dialogWrapper.confirm (read `report`); cancelling changes nothing.
 */
@Component({
  selector: 'app-cutting-report-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, NgIf, DecimalPipe, AutocompleteLibModule, ModalContentDirective, ModalDialogComponent, NumericInputDirective],
  templateUrl: './cutting-report-dialog.component.html',
  styleUrl: './cutting-report-dialog.component.scss',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: CuttingReportDialogComponent
  }]
})
export class CuttingReportDialogComponent implements ModalContentDirective, ModalDialog {
  @ViewChild('cutting_report_dialog') dialogWrapper!: ModalDialogComponent;
  @ViewChild('remainingInput', { read: ElementRef }) remainingInput?: ElementRef<HTMLInputElement>;

  employees: Employee[] = [];
  allocation_id = 0;
  customer_code = '';
  purchase_id = 0;
  allocation_quantity = 0;
  start_date = '';
  end_date = '';
  employee_name = '';
  babies_cut: number | null = 0;
  /** The most the allocation can have left: its quantity. */
  max = 0;
  remaining: number | null = 0;
  attemptedClose = false;
  remaining_options: any = { minimumValue: '0', decimalPlaces: 0, emptyInputBehavior: 'null' };
  cut_options: any = { minimumValue: '0', decimalPlaces: 0, emptyInputBehavior: 'null' };

  editedObject = null;
  close: EventEmitter<any> = new EventEmitter<any>();

  constructor(private translation: TranslationService, private reportsService: AllocationReportsService) { }

  open(options: { allocation_id: number, customer_code: string, purchase_id: number, allocation_quantity: number, current_remaining: number, babies_cut: number }) {
    this.allocation_id = options.allocation_id;
    this.customer_code = options.customer_code ?? '';
    this.purchase_id = options.purchase_id;
    this.allocation_quantity = Number(options.allocation_quantity) || 0;
    this.max = Math.max(0, Math.floor(this.allocation_quantity));
    this.babies_cut = Math.max(0, Math.round(Number(options.babies_cut) || 0));
    this.remaining = Math.min(Math.max(0, Math.round(Number(options.current_remaining) || 0)), this.max);
    this.remaining_options = { minimumValue: '0', maximumValue: String(this.max), decimalPlaces: 0, emptyInputBehavior: 'null' };
    this.start_date = '';
    this.end_date = '';
    this.employee_name = '';
    this.reportsService.getEmployees().subscribe({ next: employees => this.employees = employees, error: () => { } });
    this.dialogWrapper.modalTitle = this.translation.t('customers:bank.report.title');
    this.dialogWrapper.btnSaveText = this.translation.t('common:actions.save');
    this.dialogWrapper.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialogWrapper.open();
  }

  // The autocomplete's model is the selected employee (an object) when picked from the list, and a string when typed: the name is the text
  onEmployeeChange(value: string | { name: string } | null) {
    this.employee_name = (value && typeof value === 'object') ? value.name : (value ?? '');
  }

  get employee_ok(): boolean { return this.employee_name.trim().length > 0; }
  get remaining_ok(): boolean { return this.remaining !== null && Number.isInteger(this.remaining) && this.remaining >= 0 && this.remaining <= this.max; }
  get cut_ok(): boolean { return this.babies_cut !== null && Number.isInteger(this.babies_cut) && this.babies_cut >= 0; }
  get dates_filled(): boolean { return !!this.start_date && !!this.end_date; }
  get dates_ok(): boolean { return !this.start_date || !this.end_date || this.end_date >= this.start_date; }
  get is_valid(): boolean { return this.employee_ok && this.remaining_ok && this.cut_ok && this.dates_filled && this.dates_ok; }

  /** What the user confirmed. */
  get report(): CuttingReport {
    return {
      employee_name: this.employee_name.trim(),
      employee_id: this.employees.find(e => e.name.toLowerCase() === this.employee_name.trim().toLowerCase())?.id ?? 0,
      start_date: this.start_date || null,
      end_date: this.end_date || null,
      babies_cut: this.babies_cut ?? 0,
      allocation_quantity: this.allocation_quantity,
      remaining_quantity: this.remaining ?? 0
    };
  }

  onOpen(): void {
    this.attemptedClose = false;
    setTimeout(() => {
      this.remainingInput?.nativeElement.focus();
      this.remainingInput?.nativeElement.select();
    }, 0);
  }

  beforeClose(reason: DialogClosingReason): Boolean {
    if (reason == DialogClosingReason.cancel) {
      return true;
    }
    this.attemptedClose = true;
    return this.is_valid;
  }
}
