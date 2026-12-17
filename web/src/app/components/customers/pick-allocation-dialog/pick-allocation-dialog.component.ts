import { Component, EventEmitter, inject, Output, ViewChild } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { AllocationOptionBank, PickSegments } from '../../../../types';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { OrdersService } from '../../../services/orders.service';
import { ToastService } from '../../../services/toast.service';
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

/**
 * Picking the babies allocation of a tentative order, for its wall, its crown, or both (one allocation of the same material).
 * It lists the customer's allocations of the material by bank, with what each has against what the order needs.
 * Picking moves the babies to the order; `picked` is then emitted.
 */
@Component({
  selector: 'app-pick-allocation-dialog',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, DecimalPipe, ModalDialogComponent],
  templateUrl: './pick-allocation-dialog.component.html'
})
export class PickAllocationDialogComponent {
  private ordersService = inject(OrdersService);
  private toastService = inject(ToastService);
  private translation = inject(TranslationService);

  @Output() picked = new EventEmitter<void>();
  @ViewChild('pick_dialog') dialog!: ModalDialogComponent;

  order_id = 0;
  segments: PickSegments = 'wall';
  material_name = '';
  material_color = '';
  banks: AllocationOptionBank[] = [];
  loading = false;
  saving = false;
  /** The allocations whose table of babies is open (all are closed at first). */
  expanded = new Set<number>();

  open(order_id: number, segments: PickSegments, material_name: string, material_color: string) {
    this.order_id = order_id;
    this.segments = segments;
    this.material_name = material_name;
    this.material_color = material_color;
    this.banks = [];
    this.expanded.clear();
    this.loading = true;
    this.saving = false;
    this.dialog.modalTitle = this.translation.t(`customers:order_editor.tentative.pick_${segments}`);
    this.dialog.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialog.open();
    this.ordersService.getAllocationOptions(order_id, segments).subscribe({
      next: options => {
        this.banks = options.banks;
        this.loading = false;
      },
      error: error => {
        this.loading = false;
        this.toastService.showError(error?.error?.message || error?.message);
        this.dialog.onCancel();
      }
    });
  }

  toggle(allocation_id: number) {
    if (!this.expanded.delete(allocation_id)) {
      this.expanded.add(allocation_id);
    }
  }

  pick(allocation_id: number) {
    if (this.saving) {
      return;
    }
    this.saving = true;
    this.ordersService.pickAllocation(this.order_id, this.segments, allocation_id).subscribe({
      next: result => {
        this.saving = false;
        this.toastService.showSuccess(result.message);
        this.dialog.onCancel();
        this.picked.emit();
      },
      error: error => {
        this.saving = false;
        this.toastService.showError(error?.error?.message || error?.message);
      }
    });
  }
}
