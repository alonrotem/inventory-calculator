import { Component, EventEmitter, Output, ViewChild } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WingsListItem } from '../../../../types';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

type FilterKey = 'crown' | 'top' | 'width';

interface Filter {
  key: FilterKey;
  label: string;
  enabled: boolean;
  values: number[];   // the distinct values of the wings, ascending
  index: number;      // the slider's position in values
}

/**
 * Lists the wings available to the customer, optionally filtered by the longest crown, the top length and the total hat width
 * (L1 + knife width + longest crown). Each filter shows the wings which are not bigger than the slider's value.
 * Clicking a wing emits `picked` with its id and closes the dialog.
 */
@Component({
  selector: 'app-order-assistant-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, DecimalPipe, ModalDialogComponent],
  templateUrl: './order-assistant-dialog.component.html'
})
export class OrderAssistantDialogComponent {
  constructor(private translation: TranslationService) {}

  @Output() picked = new EventEmitter<number>();
  @ViewChild('assistant_dialog') dialog!: ModalDialogComponent;

  wings: WingsListItem[] = [];
  filters: Filter[] = [];

  private value_of(wing: WingsListItem, key: FilterKey): number | null {
    switch(key) {
      case 'crown': return wing.crown_longest;
      case 'top': return wing.top_length;
      default: return wing.net_height;
    }
  }

  open(wings: WingsListItem[]) {
    this.wings = wings;
    const labels: Record<FilterKey, string> = {
      crown: this.translation.t('customers:order_assistant.crown'),
      top: this.translation.t('customers:order_assistant.top'),
      width: this.translation.t('customers:order_assistant.width')
    };
    this.filters = (['crown', 'top', 'width'] as FilterKey[]).map(key => {
      const values = wings.map(w => this.value_of(w, key)).filter((v): v is number => v !== null && v !== undefined).map(Number);
      const distinct = Array.from(new Set(values)).sort((a, b) => a - b);
      return { key, label: labels[key], enabled: false, values: distinct, index: 0 };
    });
    this.dialog.modalTitle = this.translation.t('customers:order_assistant.title');
    this.dialog.btnCancelText = this.translation.t('common:actions.cancel');
    this.dialog.open();
  }

  get filtered_wings(): WingsListItem[] {
    return this.wings.filter(w => this.filters.every(f => {
      if(!f.enabled) return true;
      const v = this.value_of(w, f.key);
      return v !== null && v !== undefined && Number(v) === f.values[f.index];
    }));
  }

  value(wing: WingsListItem, key: FilterKey): number | null {
    return this.value_of(wing, key);
  }

  pick(wing: WingsListItem) {
    this.dialog.onCancel();
    this.picked.emit(wing.id);
  }
}
