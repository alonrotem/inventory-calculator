import { Component, ElementRef, EventEmitter, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIf } from '@angular/common';
import { ModalDialog } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

/**
 * Asks how many tails are left in an allocation (a whole number, 0 up to the quantity of the allocation).
 * It opens after the babies of the allocation were edited: the babies do not change the remaining tails by themselves.
 * Confirming sends the number through dialogWrapper.confirm (read `remaining`); cancelling keeps the current remaining quantity.
 */
@Component({
  selector: 'app-remaining-tails-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, NgIf, ModalContentDirective, ModalDialogComponent, NumericInputDirective],
  templateUrl: './remaining-tails-dialog.component.html',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: RemainingTailsDialogComponent
  }]
})
export class RemainingTailsDialogComponent implements ModalContentDirective, ModalDialog {
  @ViewChild('remaining_tails_dialog') dialogWrapper!: ModalDialogComponent;
  @ViewChild('remainingInput', { read: ElementRef }) remainingInput?: ElementRef<HTMLInputElement>;

  allocation_id = 0;
  /** The most the allocation can have left: its quantity. */
  max = 0;
  /** What the user typed: it starts as the remaining quantity of the allocation. */
  remaining: number | null = 0;
  attemptedClose = false;
  numeric_options: any = { minimumValue: '0', decimalPlaces: 0, emptyInputBehavior: 'null' };

  editedObject = null;
  close: EventEmitter<any> = new EventEmitter<any>();

  constructor(private translation: TranslationService) { }

  open(allocation_id: number, current_remaining: number, max: number) {
    this.allocation_id = allocation_id;
    this.max = Math.max(0, Math.floor(Number(max) || 0));
    this.remaining = Math.min(Math.max(0, Math.round(Number(current_remaining) || 0)), this.max);
    this.numeric_options = { minimumValue: '0', maximumValue: String(this.max), decimalPlaces: 0, emptyInputBehavior: 'null' };
    this.dialogWrapper.modalTitle = this.translation.t('customers:bank.dialogs.remaining_title');
    this.dialogWrapper.btnSaveText = this.translation.t('common:actions.save');
    this.dialogWrapper.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialogWrapper.open();
  }

  get is_valid(): boolean {
    return this.remaining !== null && Number.isInteger(this.remaining) && this.remaining >= 0 && this.remaining <= this.max;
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
