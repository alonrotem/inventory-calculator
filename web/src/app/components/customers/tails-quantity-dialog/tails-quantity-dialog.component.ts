import { Component, ElementRef, EventEmitter, inject, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalDialog } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

export type TailsDialogMode = 'edit' | 'topup';

/**
 * Changes the cut tails of a tails (H material) allocation: either edits the current number (up to the quantity of the allocation),
 * or tops it up (by up to the tails left in the allocation).
 * Confirming is sent through dialogWrapper.confirm (read `new_quantity`).
 */
@Component({
  selector: 'app-tails-quantity-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, ModalContentDirective, ModalDialogComponent, NumericInputDirective],
  templateUrl: './tails-quantity-dialog.component.html',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: TailsQuantityDialogComponent
  }]
})
export class TailsQuantityDialogComponent implements ModalContentDirective, ModalDialog {
  private static instances = 0;
  /** Keeps the element ids apart: each bank has its own dialog. */
  readonly uid = 'tails' + (++TailsQuantityDialogComponent.instances);

  private translation = inject(TranslationService);

  @ViewChild('tails_dialog') dialogWrapper!: ModalDialogComponent;
  @ViewChild('amountInput', { read: ElementRef }) amountInput?: ElementRef<HTMLInputElement>;

  allocation_id = 0;
  mode: TailsDialogMode = 'topup';
  current = 0;
  amount: number | null = 0;
  max_edit = 0;
  max_topup = 0;
  attemptedClose = false;
  edit_options: any = {};
  topup_options: any = {};

  editedObject = null;
  close: EventEmitter<any> = new EventEmitter<any>();

  open(allocation_id: number, current: number, allocation_quantity: number, remaining: number) {
    const whole = (value: number) => Math.max(0, Math.floor(Number(value) || 0));
    const options = (max: number) => ({ minimumValue: '0', maximumValue: String(max), decimalPlaces: 0, emptyInputBehavior: 'null' });
    this.allocation_id = allocation_id;
    this.current = Number(current) || 0;
    this.max_edit = whole(allocation_quantity);
    this.max_topup = whole(remaining);
    this.edit_options = options(this.max_edit);
    this.topup_options = options(this.max_topup);
    this.set_mode('topup');
    this.dialogWrapper.modalTitle = this.translation.t('customers:bank.dialogs.tails_title');
    this.dialogWrapper.btnSaveText = this.translation.t('common:actions.save');
    this.dialogWrapper.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialogWrapper.open();
  }

  set_mode(mode: TailsDialogMode) {
    this.mode = mode;
    this.amount = mode == 'edit' ? Math.min(Math.floor(this.current), this.max_edit) : 0;
    this.attemptedClose = false;
  }

  get max(): number {
    return this.mode == 'edit' ? this.max_edit : this.max_topup;
  }

  get is_valid(): boolean {
    return this.amount !== null && Number.isInteger(this.amount) && this.amount >= 0 && this.amount <= this.max;
  }

  /** The cut tails after the change. An edit which leaves the shown number as it is changes nothing (there may be half tails). */
  get new_quantity(): number {
    const amount = this.amount ?? 0;
    if (this.mode == 'topup') {
      return this.current + amount;
    }
    return amount == Math.floor(this.current) ? this.current : amount;
  }

  onOpen(): void {
    this.attemptedClose = false;
    setTimeout(() => {
      this.amountInput?.nativeElement.focus();
      this.amountInput?.nativeElement.select();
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
