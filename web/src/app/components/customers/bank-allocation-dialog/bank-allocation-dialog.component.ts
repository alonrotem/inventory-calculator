import { AfterViewInit, Component, EventEmitter, Input, ViewChild, inject } from '@angular/core';
import { Bank_Allocation_Type, Customer_Bank_Baby_Allocation, ModalDialog } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { FormsModule, NgForm } from '@angular/forms';
import { DecimalPipe, NgClass, NgIf } from '@angular/common';
import { CapacityBarComponent } from '../../raw-material/capacity-bar/capacity-bar.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';

@Component({
  selector: 'app-bank-allocation-dialog',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe,  ModalContentDirective, ModalDialogComponent, FormsModule, NgClass, NgIf, CapacityBarComponent, NgSelectModule, DecimalPipe, NumericInputDirective ],
  templateUrl: './bank-allocation-dialog.component.html',
  styleUrl: './bank-allocation-dialog.component.scss',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: BankAllocationDialogComponent
  }]
})
export class BankAllocationDialogComponent implements ModalContentDirective, ModalDialog {
  private translation = inject(TranslationService);

  @ViewChild("allocation_dialog") dialogWrapper!: ModalDialogComponent;
  @ViewChild("quantityForm") quantityForm!: NgForm;
  @ViewChild("meter") meter!: CapacityBarComponent;
  @Input() isNew: boolean = false;
  @Input() RemainingInBank: number = 0;
  @Input() QuantityInBank: number = 0;
  @Input() CurrentQuantity: number = 0;
  @Input() MaxQuantity: number = 0;
  /** The allocation cannot be reduced below what was already cut from it (babies, or tails). It is part of the red "allocated" part of the bar. */
  @Input() MinQuantity: number = 0;
  @Input() QuantityUnits: string = "";
  @Input() AllocationType: Bank_Allocation_Type = Bank_Allocation_Type.babies;
  @Input() LockAllocationType: boolean = false;
  @Input() is_demo_customer: boolean = false;
  @Input() is_material_usable_for_h_material: boolean = true;
  attemptedClose = false;

  get allocation_type_cations(): { [key: string]: string } {
    return {
      babies: this.translation.t('customers:allocation_dialog.type_babies'),
      tails: this.translation.t('customers:allocation_dialog.type_tails')
    };
  }
  allocation_types = Object.keys(Bank_Allocation_Type)
    .map((item, index) => ({ 
      name: item, 
      caption: Object.values(Bank_Allocation_Type)[index] 
    }
  ));
  allocation_type: Bank_Allocation_Type = Bank_Allocation_Type.babies;
  Bank_Allocation_Type = Bank_Allocation_Type;
  Object = Object;

  constructor() {
  }
  
  editedObject: Customer_Bank_Baby_Allocation = {
    id: 0,
    pre_save_id: 0,
    customer_bank_id: 0,
    quantity: 0,
    remaining_quantity: 0,
    allocation_type: Bank_Allocation_Type.babies,
    tails_quantity: 0,
    tails_in_orders: 0
  };
  
  open(){
    //console.log("opening with AllocationType:"); console.dir(this.AllocationType);
    this.dialogWrapper.open();
  }

  onOpen(): void {

    this.attemptedClose = false;
    this.meter.bankQuantity = this.QuantityInBank - this.RemainingInBank;
    //console.log("this.meter.bankQuantity " + this.meter.bankQuantity);
    this.meter.materialInUse = this.QuantityInBank - (this.CurrentQuantity + this.RemainingInBank) + this.MinQuantity;
    //console.log("this.meter.materialInUse " + this.meter.materialInUse);
    this.meter.totalCapacity = this.QuantityInBank;
    //console.log("this.meter.totalCapacity " + this.meter.totalCapacity);
    if(!this.is_material_usable_for_h_material){
      this.allocation_types = this.allocation_types.filter(t => t.name != "tails");
    }
    this.meter.recalculate();
  }

  beforeClose(reason: DialogClosingReason): Boolean {
    if(reason == DialogClosingReason.cancel) {
      return true;
    }
    //console.dir(this.editedObject);
    this.attemptedClose = true;
    this.quantityForm.form.markAllAsTouched();
    let okToClose = ((this.is_demo_customer) || ((this.CurrentQuantity > 0) && (this.CurrentQuantity <= this.MaxQuantity))) && (this.CurrentQuantity >= this.MinQuantity);
    if(this.quantityForm.valid && okToClose){
      return true;
    }
    setTimeout(() => {
      this.quantityForm.form.markAsUntouched();
      this.quantityForm.form.controls["allocationQuantity"].markAsUntouched();
    }, 3000); 
    return false;    
    //return ((this.quantityForm && this.quantityForm.valid != null)? this.quantityForm.valid : true);
  }

  close: EventEmitter<Customer_Bank_Baby_Allocation> = new EventEmitter<Customer_Bank_Baby_Allocation>();

  capacityBarChanged(quantity:number){
    this.CurrentQuantity = Math.round(this.meter.notInUseCapacity) + this.MinQuantity;
  }

  quantityChanged() {
    //console.log("this.CurrentQuantity " + this.CurrentQuantity + ", this.MaxQuantity " + this.MaxQuantity);
    if(this.CurrentQuantity >= 0 && this.CurrentQuantity <= this.MaxQuantity){
      this.meter.bankQuantity = Math.max(this.CurrentQuantity, this.MinQuantity) + this.meter.materialInUse - this.MinQuantity;
      this.meter.recalculate();  
    }
  }
}
