import { Component, EventEmitter, inject, Output, ViewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TailsOptionAllocation, TailsOptionBank, TailsOptionMaterial, TailsOptionSide } from '../../../../types';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { OrdersService } from '../../../services/orders.service';
import { ToastService } from '../../../services/toast.service';
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

type Side = 'l' | 'r';

/**
 * Picking the tails allocation(s) of a tentative order which has a tails overdraft (HL, HR, or both).
 * Each side with an overdraft needs a material (locked when the order has one) and an allocation of tails with enough of them to cover it.
 * The right side can use the allocation of the left side. Picking moves the tails to the order; `picked` is then emitted.
 */
@Component({
  selector: 'app-pick-tails-dialog',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, NgTemplateOutlet, ModalDialogComponent],
  templateUrl: './pick-tails-dialog.component.html'
})
export class PickTailsDialogComponent {
  private ordersService = inject(OrdersService);
  private toastService = inject(ToastService);
  private translation = inject(TranslationService);

  @Output() picked = new EventEmitter<void>();
  @ViewChild('pick_dialog') dialog!: ModalDialogComponent;

  readonly all_sides: Side[] = ['l', 'r'];
  order_id = 0;
  sides: TailsOptionSide[] = [];
  materials: TailsOptionMaterial[] = [];
  loading = false;
  saving = false;
  /** The right side takes the allocation of the left side (when both have an overdraft). */
  same_allocation = false;
  /** The material and the allocation picked by the user, of each side (0: none). */
  material_id: Record<Side, number> = { l: 0, r: 0 };
  allocation_id: Record<Side, number> = { l: 0, r: 0 };

  open(order_id: number) {
    this.order_id = order_id;
    this.sides = [];
    this.materials = [];
    this.material_id = { l: 0, r: 0 };
    this.allocation_id = { l: 0, r: 0 };
    this.same_allocation = false;
    this.loading = true;
    this.saving = false;
    this.dialog.modalTitle = this.translation.t('customers:order_editor.tentative.tails.title');
    this.dialog.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialog.open();
    this.ordersService.getTailsOptions(order_id).subscribe({
      next: options => {
        this.sides = options.sides;
        this.materials = options.materials;
        const l = this.side_info('l'), r = this.side_info('r');
        this.same_allocation = !!l && !!r && !(l.material_id > 0 && r.material_id > 0 && l.material_id !== r.material_id);
        this.loading = false;
      },
      error: error => {
        this.loading = false;
        this.toastService.showError(error?.error?.message || error?.message);
        this.dialog.onCancel();
      }
    });
  }

  side_info(side: Side): TailsOptionSide | undefined {
    return this.sides.find(s => s.side === side);
  }

  overdraft_of(side: Side): number {
    return this.side_info(side)?.overdraft ?? 0;
  }

  /** Both sides have an overdraft, so the right one can use the allocation of the left one. */
  get can_choose_same(): boolean {
    return !!this.side_info('l') && !!this.side_info('r');
  }

  /** The materials of the two sides are picked already, and they differ. */
  get materials_differ(): boolean {
    const l = this.side_info('l')?.material_id ?? 0, r = this.side_info('r')?.material_id ?? 0;
    return l > 0 && r > 0 && l !== r;
  }

  /** The right side uses the allocation of the left one (and has no section of its own). */
  get shared(): boolean {
    return this.same_allocation && this.can_choose_same && !this.materials_differ;
  }

  show_section(side: Side): boolean {
    return !!this.side_info(side) && !(side === 'r' && this.shared);
  }

  /** The material the order has for the side already (0: none yet). When the allocation is shared, the left side takes the right one's material too. */
  locked_material(side: Side): number {
    const own = this.side_info(side)?.material_id ?? 0;
    return (side === 'l' && this.shared) ? (own || this.side_info('r')?.material_id || 0) : own;
  }

  selected_material_id(side: Side): number {
    return this.locked_material(side) || this.material_id[side];
  }

  selected_material(side: Side): TailsOptionMaterial | undefined {
    return this.materials.find(m => m.id === this.selected_material_id(side));
  }

  banks_of(side: Side): TailsOptionBank[] {
    return this.selected_material(side)?.banks ?? [];
  }

  /** The tails the side needs from an allocation: its overdraft, plus the other side's when both use the allocation. */
  required_for(side: Side, allocation_id: number): number {
    let required = this.overdraft_of(side);
    const other: Side = side === 'l' ? 'r' : 'l';
    if(side === 'l' && this.shared) {
      required += this.overdraft_of('r');
    }
    else if(!this.shared && this.side_info(other) && this.allocation_id[other] === allocation_id) {
      required += this.overdraft_of(other);
    }
    return required;
  }

  enough(side: Side, allocation: TailsOptionAllocation): boolean {
    return allocation.remaining_quantity >= this.required_for(side, allocation.id);
  }

  picked_material_id(side: Side): number {
    return this.material_id[side];
  }

  picked_allocation_id(side: Side): number {
    return this.allocation_id[side];
  }

  material_changed(side: Side, material_id: number) {
    this.material_id[side] = material_id;
    this.allocation_id[side] = 0;
  }

  allocation_picked(side: Side, allocation_id: number) {
    this.allocation_id[side] = allocation_id;
  }

  same_changed(same: boolean) {
    this.same_allocation = same;
    // the picks depend on what the other side takes: start again
    this.allocation_id = { l: 0, r: 0 };
  }

  private allocation_of(side: Side): TailsOptionAllocation | undefined {
    return this.banks_of(side).flatMap(b => b.allocations).find(a => a.id === this.allocation_id[side]);
  }

  /** Every side that needs a pick has an allocation with enough tails. */
  can_confirm = (): boolean => {
    if(this.loading || this.saving || this.sides.length === 0) {
      return false;
    }
    return this.all_sides.filter(side => this.show_section(side)).every(side => {
      const allocation = this.allocation_of(side);
      return !!allocation && this.enough(side, allocation);
    });
  };

  confirm() {
    const picks: { l?: number, r?: number } = {};
    for(const side of this.all_sides) {
      if(this.side_info(side)) {
        picks[side] = (side === 'r' && this.shared) ? this.allocation_id.l : this.allocation_id[side];
      }
    }
    this.saving = true;
    this.ordersService.pickTails(this.order_id, picks).subscribe({
      next: result => {
        this.saving = false;
        this.toastService.showSuccess(result.message);
        this.picked.emit();
      },
      error: error => {
        this.saving = false;
        this.toastService.showError(error?.error?.message || error?.message);
      }
    });
  }
}
