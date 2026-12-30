import { AfterViewInit, Component, EventEmitter, Input, OnChanges, OnInit, Output, QueryList, SimpleChanges, viewChild, ViewChild, ViewChildren, inject } from '@angular/core';
import { Baby, Customer, Allocation_Baby, Customer_Bank, Customer_Bank_Baby_Allocation, Wing, ShortWingsInfo, Bank_Allocation_Type, BasicUserInfoStatus, WorkQuota } from '../../../../types';
import { RouterModule } from '@angular/router';
import { AsyncPipe, DecimalPipe, NgClass, NgFor, NgIf } from '@angular/common';
import { FilterPipe } from '../../../utils/pipes/filter-pipe';
import { faChartPie, faCheck, faClipboardList, faPaperPlane, faCodeMerge, faPencil, faSave, faTrashCan, faTriangleExclamation, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ConfirmationDialogComponent } from '../../common/confirmation-dialog/confirmation-dialog.component';
import { BankAllocationDialogComponent } from '../bank-allocation-dialog/bank-allocation-dialog.component';
import { BabyEditorDialogComponent } from '../../babies/baby-editor-dialog/baby-editor-dialog.component';
import { CuttingReportDialogComponent } from '../cutting-report-dialog/cutting-report-dialog.component';
import { WorkQuotaDialogComponent } from '../work-quota-dialog/work-quota-dialog.component';
import { AllocationReportsService } from '../../../services/allocation-reports.service';
import { CuttingReportsListDialogComponent } from '../cutting-reports-list-dialog/cutting-reports-list-dialog.component';
import { SortPipe } from '../../../utils/pipes/sort-pipe';
import { RawMaterialHistoryDialogComponent } from '../../raw-material/raw-material-history-dialog/raw-material-history-dialog.component';
import { WingsService } from '../../../services/wings.service';
import { AllocationPickerComponent } from '../allocation-picker/allocation-picker.component';
import { SumPipe } from '../../../utils/pipes/sum-pipe';
import { CustomersService } from '../../../services/customers.service';
import { OrderAdvisorComponent } from "../order-advisor/order-advisor.component";
import { aggregated_babies } from '../../../services/hats-calculator.service';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { MiscUtils } from '../../../utils/misc-utils';
import { NumericInputDirective } from '../../../utils/directives/auto-numeric.directive';
import { UsersService } from '../../../services/users.service';
import { HasPermissionPipe } from '../../../utils/pipes/has-permission.pipe';
import { tap } from 'rxjs';
import { SettingsService } from '../../../services/settings.service';
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import html2pdf from 'html2pdf.js';

@Component({
  selector: 'app-customer-banks-table',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, RouterModule, NgFor, FilterPipe, NgIf, FaIconComponent, NgClass,
    DecimalPipe, ConfirmationDialogComponent, BankAllocationDialogComponent,
    BabyEditorDialogComponent, CuttingReportDialogComponent, CuttingReportsListDialogComponent, WorkQuotaDialogComponent, SortPipe, RawMaterialHistoryDialogComponent, AllocationPickerComponent,
    SumPipe, OrderAdvisorComponent, FormsModule, NumericInputDirective, AsyncPipe, HasPermissionPipe],
  templateUrl: './customer-banks-table.component.html',
  styleUrl: './customer-banks-table.component.scss'
})
export class CustomerBanksTableComponent implements OnInit, AfterViewInit, OnChanges {
  private translation = inject(TranslationService);

  @Input() customer: Customer = {
    id: 0, name: '', business_name: '', email: '', phone: '', tax_id: '',
    created_at: new Date(), updated_at: new Date(), created_by: 0, updated_by: 0,
    banks: [], banks_baby_allocations: [], babies: [],
    customer_code: '', order_seq_number: 0, is_demo_customer: false,
    knives: [],
    default_mayler_width: null,
    default_num_of_wings_per_hat: null,
    is_disabled: false
  };    
  @Input() bank: Customer_Bank = {
    raw_material_name: '',
    id: 0,
    pre_save_id: 0,
    customer_id: 0,
    raw_material_id: 0,
    quantity: 0,
    remaining_quantity: 0,
    raw_material_quantity_units: '',
    raw_material_color: '',
    allow_shortening_babies_in_pairs: false,
    is_material_usable_for_h_material: true,
    raw_material_purchase_id: 0
  };
  @Input() banks_baby_allocations: Customer_Bank_Baby_Allocation[] = [];
  @Input() babies: Allocation_Baby[] = [];
  @Input() banks_baby_allocation_type_filter: Bank_Allocation_Type | null = null;
  @Input() num_wings_per_hat: number = 44;
  @Output() bank_of_raw_material_added = new EventEmitter<number>();
  @Output() bank_deleted = new EventEmitter<number>();
  tails_allocation_in_this_bank: Customer_Bank_Baby_Allocation | undefined = undefined;
  Bank_Allocation_Type = Bank_Allocation_Type; //for the template
  faClipboardList = faClipboardList;
  faPaperPlane = faPaperPlane;
  
  userInfo: BasicUserInfoStatus | null = null;
  selectedCar: number=1;
  user$ = this.usersService.user$.pipe(
    tap(user => {
      if (user) {
        this.userInfo = user;
      }
    })
  );

  /** The user can only change the babies: the allocations themselves (create, edit, merge, delete, tails quantity) are closed to them. */
  get babies_only_mode(): boolean {
    return !this.customer.is_demo_customer && this.usersService.is_babies_only_user(this.userInfo ?? this.usersService.currentUserValue);
  }

  //Saving the original data in order to be able to reset changes
  unchanged_bank: Customer_Bank = {
    raw_material_name: '', raw_material_quantity_units: '', id: 0, pre_save_id: 0,
    customer_id: 0, raw_material_id: 0, quantity: 0, remaining_quantity: 0,
    raw_material_color: '',
    allow_shortening_babies_in_pairs: false,
    is_material_usable_for_h_material: true,
    raw_material_purchase_id: 0
  };
  unchanged_banks_baby_allocations: Customer_Bank_Baby_Allocation[] = [];
  unchanged_babies: Allocation_Baby[] = [];

  @Input() wing_id: number = 0;
  @Input() raw_material_quantity_units: string = "";
  @Input() collapsed_babies_lists: boolean = true;
  @Input() selectable_allocatoin: boolean = false; 
  /** The allocation that is the selected one (when picking): it is highlighted and has no "select" button. */
  @Input() selected_allocation_id: number | null = null;
  @Output() bank_changed = new EventEmitter<void>();
  @Output() allocation_selected = new EventEmitter<Customer_Bank_Baby_Allocation>();
  @Output() babies_picker_open = new EventEmitter<void>();
  @Output() babies_picker_closed = new EventEmitter<void>();
  @Output() afterViewInit = new EventEmitter<void>();
  @Output() babies_updated = new EventEmitter<Allocation_Baby[]>();
  @Output() customer_updated = new EventEmitter<Customer>();
  @Input() show_hat_advisor: boolean = false;
  @Input() advisor_show_options_button: boolean = true;
  @ViewChild('confirm_action') confirm_action!: ConfirmationDialogComponent;
  //@ViewChild('delete_allocation_dialog') delete_allocation_dialog!: ConfirmationDialogComponent;
  //@ViewChild('not_enough_material') not_enough_material!: ConfirmationDialogComponent;
  //@ViewChild('save_before_select') save_before_select!: ConfirmationDialogComponent;
  @ViewChild('allocation_dialog') allocation_dialog!: BankAllocationDialogComponent;
  @ViewChild('babies_picker') babies_picker!: BabyEditorDialogComponent;
  @ViewChild('cutting_report_dialog') cutting_report_dialog!: CuttingReportDialogComponent;
  @ViewChild('work_quota_dialog') work_quota_dialog!: WorkQuotaDialogComponent;
  @ViewChild('cutting_reports_list') cutting_reports_list!: CuttingReportsListDialogComponent;
  @ViewChild('history_dialog') history_dialog! : RawMaterialHistoryDialogComponent;
  @ViewChild('allocation_picker') allocation_picker! : AllocationPickerComponent;
  @ViewChildren('order_advisor') order_advisors!: QueryList<OrderAdvisorComponent>;
  faTriangleExclamation: IconDefinition = faTriangleExclamation;
  faPencil: IconDefinition = faPencil;
  faTrashCan: IconDefinition = faTrashCan;
  faChartPie: IconDefinition = faChartPie;
  faCodeMerge: IconDefinition = faCodeMerge;
  faCheck: IconDefinition = faCheck;
  faSave: IconDefinition = faSave;
  newAllcoationCounter: number = -1;
  pendingAllocationIdAction: number = -999;
  pendingBabyAppendAllocation: number = -999;
  //pendingBabyAppendBaby: number = -999;
  pendingMergedSourceAllocationID: number = -999;
  newAllocationIdCounter = -1;
  unsaved_changes: boolean = false;
  customer_banks_babies_reduce_from_allocation: boolean = false;

  constructor(
      private customerService: CustomersService, private wingsService: WingsService, 
      private toastService: ToastService, private reportsService: AllocationReportsService, private usersService: UsersService, private settingsService: SettingsService) {
  }
  ngOnInit(): void {
    if(this.banks_baby_allocation_type_filter == Bank_Allocation_Type.babies){}
  }

  ngOnChanges(changes: SimpleChanges): void {
    //console.dir("changes!!!");
    //console.dir(changes);
    if(changes['bank'] && changes['bank'].firstChange && !changes["bank"].previousValue){
      this.bank_of_raw_material_added.emit(this.bank.raw_material_id);
    }
  }

  undo_changes(){
    //Saving the original data in order to be able to reset changes
    this.bank = (JSON.parse(JSON.stringify(this.unchanged_bank)));
    this.banks_baby_allocations = (JSON.parse(JSON.stringify(this.unchanged_banks_baby_allocations)));
    this.babies = (JSON.parse(JSON.stringify(this.unchanged_babies)));
    this.bank = (JSON.parse(JSON.stringify(this.unchanged_bank)));
    this.unsaved_changes = false;
  }
 
  ngAfterViewInit(): void {
    this.settingsService.getSettings(["customer_banks_babies_reduce_from_allocation"]).subscribe({
      next: (setting:Record<string, any>) => { 
        this.customer_banks_babies_reduce_from_allocation = setting["customer_banks_babies_reduce_from_allocation"]; 
      },
      error: (err: any) => { console.error(err) }
    });

    //Saving the original data in order to be able to reset changes
    this.unchanged_bank = (JSON.parse(JSON.stringify(this.bank)));
    this.unchanged_banks_baby_allocations = (JSON.parse(JSON.stringify(this.banks_baby_allocations)));
    this.unchanged_babies = (JSON.parse(JSON.stringify(this.babies)));

    //does this bank have an allocation for tails?
    //if so, pass it to the order calculator (in the querystring), when opened
    this.tails_allocation_in_this_bank = this.banks_baby_allocations.find(alloc => alloc.allocation_type == Bank_Allocation_Type.tails && alloc.customer_bank_id == this.bank.id);

    //this.babies_picker.appendBaby.subscribe((baby_info: { length: number; quantity: number }) => { this.append_baby(baby_info) });
    this.babies_picker.babiesUpdated.subscribe((babies_info: {changes_made: boolean, babies: { length: number; quantity: number }[]}) => { 
      /*
          this.pendingBabyAppendAllocation = bank_allocation_id;
    const curr_baby = this.babies.find(b => 
      b.allocation_id == bank_allocation_id && b.length == baby_length
    );*/
      if(babies_info.changes_made) {
        // the babies that were cut: what was added to each length (by typing the quantity or by topping up)
        let babies_cut = 0;
        babies_info.babies.forEach(baby_info => { 
          const before = this.babies.find(b => b.allocation_id == this.pendingBabyAppendAllocation && b.length == baby_info.length)?.quantity ?? 0;
          babies_cut += Math.max(0, (Number(baby_info.quantity) || 0) - before);
        });
        babies_info.babies.forEach(baby_info => { 
          const baby_to_update = this.babies.find(b => b.allocation_id == this.pendingBabyAppendAllocation && b.length == baby_info.length);
          if(baby_to_update) {
            baby_to_update.quantity = baby_info.quantity;
          }
          else {
            this.babies.push({
              id: 0,
              allocation_id: this.pendingBabyAppendAllocation,
              length: baby_info.length,
              quantity: baby_info.quantity,
              quantity_in_pending_orders: 0
            });
          }
        });
        this.babies_updated.emit(this.babies);
        this.unsaved_changes = true;

        // the babies do not change the remaining tails of the allocation: the user reports on the cutting (after this dialog is gone)
        const edited_allocation = this.banks_baby_allocations.find(a => a.id == this.pendingBabyAppendAllocation);
        if(edited_allocation) {
          this.open_cutting_report(edited_allocation, babies_cut);
        }
      }
    });
    // the only place where the user says how many babies are left in a babies allocation. The report is saved with the customer.
    this.cutting_report_dialog.dialogWrapper.confirm.subscribe(() => {
      const allocation = this.banks_baby_allocations.find(a => a.id == this.cutting_report_dialog.allocation_id);
      if(allocation) {
        const report = this.cutting_report_dialog.report;
        // (for a report about a quota sent for work, this is the remaining quantity after reducing what the worker returned)
        allocation.remaining_quantity = report.remaining_quantity;
        allocation.cutting_reports = [...(allocation.cutting_reports ?? []), report];
        this.unsaved_changes = true;
      }
    });
    // a quota sent for work: saved at once (the allocation itself is not changed: its remaining tails change when the cutting report says so)
    this.work_quota_dialog.dialogWrapper.confirm.subscribe(() => {
      this.reportsService.addQuota(this.work_quota_dialog.quota).subscribe({
        next: () => this.toastService.showSuccess(this.translation.t('customers:bank.quota.saved')),
        error: () => this.toastService.showError(this.translation.t('customers:bank.quota.save_failed'))
      });
    });
    this.babies_picker.dialogWrapper.close.subscribe(() => {  this.babies_picker_closed.emit(); });
    this.babies_picker.dialogWrapper.cancel.subscribe(() => {  this.babies_picker_closed.emit(); });

    this.allocation_dialog.dialogWrapper.modalTitle = this.translation.t('customers:bank.dialogs.manage_allocation');

    //test
    
    this.allocation_dialog.dialogWrapper.confirm.subscribe(() => { 
      const allocationType = this.allocation_dialog.allocation_type;
      //console.log("CLOSED WITH " + this.allocation_dialog.allocation_type); console.dir(x); 
      this.allocation_dialog_closed(this.allocation_dialog.CurrentQuantity, allocationType);
    });

    this.allocation_picker.dialogWrapper.confirm.subscribe((target_allocation_id: number) => {
      this.merge_allocation(this.pendingMergedSourceAllocationID, target_allocation_id);
      this.pendingMergedSourceAllocationID = -999;
    });
    this.allocation_picker.dialogWrapper.cancel.subscribe(() => { this.pendingMergedSourceAllocationID = -999; });

    /*
    this.order_advisors.forEach(advisor => {
      advisor.triggerSaveChanges.subscribe(() => {
        console.log(this.customer);
      });
    });
    */
    
    this.afterViewInit.emit();
  }

  /**
   * What was used of an allocation, a tail for each: what is not left in it (for a babies allocation the user says how many are left; for a tails allocation
   * it is the tails in orders). It is the minimum that the allocation can be reduced to (the red part of the bar).
   */
  allocation_cut(allocation: Customer_Bank_Baby_Allocation): number {
    return Math.max(0, (Number(allocation.quantity) || 0) - (Number(allocation.remaining_quantity) || 0));
  }

  /** The blank worksheet (A4, in the language in use) for the worker who cuts the babies of a babies allocation: only the allocation and the material are filled. */
  private build_worksheet(allocation: Customer_Bank_Baby_Allocation): HTMLElement {
    const t = (key: Parameters<TranslationService['t']>[0], params?: Record<string, unknown>) => this.translation.t(key, params);
    const color = this.translation.enumLabel('common:colors.', this.bank.raw_material_color);
    const material = [this.bank.raw_material_name, color].filter(x => !!x).join(' ');
    const allocation_label = allocation.id > 0 ? String(allocation.id) : '';

    const sheet = document.createElement('div');
    sheet.dir = this.translation.dir;
    sheet.style.cssText = 'width:186mm; height:258mm; display:flex; flex-direction:column; justify-content:center; background:#fff; color:#000; font-family:Arial, sans-serif; font-size:11pt; box-sizing:border-box;';
    const add = (parent: HTMLElement, tag: string, text = '', style = '') => {
      const element = document.createElement(tag);
      element.textContent = text;
      element.style.cssText = style;
      parent.appendChild(element);
      return element;
    };
    const field = (parent: HTMLElement, label: string, value: string, width: string) => {
      const cell = add(parent, 'div', '', `width:${width}; display:flex; align-items:flex-end; gap:2mm;`);
      add(cell, 'span', label, 'white-space:nowrap; height:1.4em; line-height:1.4em;');
      add(cell, 'span', value, 'flex:1; border-bottom:1px solid #000; height:1.4em; line-height:1.4em; padding-inline:1mm; box-sizing:border-box; overflow:hidden; white-space:nowrap;');
    };
    const header_row = () => add(sheet, 'div', '', 'display:flex; justify-content:space-between; gap:10mm; margin-bottom:14mm;');
    const header1 = header_row();
    field(header1, t('customers:bank.worksheet.worker'), '', '48%');
    field(header1, t('customers:bank.worksheet.date'), '', '48%');
    const header2 = header_row();
    field(header2, t('customers:bank.worksheet.material'), material, '48%');
    field(header2, t('customers:bank.worksheet.purchase'), this.bank.raw_material_purchase_id > 0 ? String(this.bank.raw_material_purchase_id) : '', '48%');
    const header3 = header_row();
    const third = 'calc((100% - 20mm) / 3)';
    field(header3, t('customers:editor.customer_code'), this.customer.customer_code ?? '', third);
    field(header3, t('customers:bank.worksheet.allocation'), allocation_label, third);
    field(header3, t('customers:bank.worksheet.total_tails'), '', third);

    // two tables side by side: 5.0 - 10.5 and 11.0 - 16.0 (the lengths which are not round numbers are in light grey)
    const tables = add(sheet, 'div', '', 'display:flex; justify-content:space-between; gap:12mm; margin-bottom:22mm;');
    const cell = 'border:1px solid #000; padding:0 2mm; height:11.5mm;';
    for (const [from, to] of [[5, 10.5], [11, 16]]) {
      const table = add(tables, 'table', '', 'flex:1; border-collapse:collapse; table-layout:fixed;');
      const head = add(table, 'tr');
      add(head, 'th', t('customers:bank.worksheet.length'), cell + 'width:22%; text-align:start; font-weight:bold;');
      for (let i = 0; i < 3; i++) {
        add(head, 'th', t('customers:bank.worksheet.count'), cell + 'width:26%; text-align:start; font-weight:bold;');
      }
      for (let length = from; length <= to; length += 0.5) {
        const grey = Number.isInteger(length) ? '' : 'background:#e6e6e6;';
        const row = add(table, 'tr');
        add(row, 'td', length.toFixed(1), cell + grey);
        for (let i = 0; i < 3; i++) {
          add(row, 'td', '', cell + grey);
        }
      }
    }
    const footer = add(sheet, 'div', '', 'display:flex;');
    field(footer, t('customers:bank.worksheet.tails_remaining'), '', '60%');
    return sheet;
  }

  async download_worksheet(allocation: Customer_Bank_Baby_Allocation) {
    const sheet = this.build_worksheet(allocation);
    const allocation_label = allocation.id > 0 ? String(allocation.id) : '';
    // (html2pdf draws a copy of the sheet in its own overlay: it is not added to the page here)
    try {
      await html2pdf().from(sheet).set({
        margin: [12, 12, 12, 12],
        filename: `${this.translation.t('customers:bank.worksheet.filename')}${allocation_label ? '_' + allocation_label : ''}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      }).save();
    }
    catch {
      this.toastService.showError(this.translation.t('common:shared.error'));
    }
  }

  /** Sends the worksheet to the printer (the print dialog of the browser) without downloading it: it is printed from a hidden frame. */
  print_worksheet(allocation: Customer_Bank_Baby_Allocation) {
    const sheet = this.build_worksheet(allocation);
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed; width:0; height:0; border:0; visibility:hidden;';
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) { frame.remove(); return; }
      win.addEventListener('afterprint', () => frame.remove());
      win.focus();
      win.print();
      setTimeout(() => frame.remove(), 120000);   // when the browser does not tell that the printing is over
    };
    frame.srcdoc = `<!doctype html><html dir="${this.translation.dir}" lang="${this.translation.language}"><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 12mm; }
      html, body { margin: 0; padding: 0; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    </style></head><body>${sheet.outerHTML}</body></html>`;
    document.body.appendChild(frame);
  }

  /** The list of the baby cutting reports of an allocation, with what they are about. */
  open_cutting_reports(allocation: Customer_Bank_Baby_Allocation) {
    this.cutting_reports_list.open({
      allocation_id: allocation.id,
      material: [this.bank.raw_material_name, this.translation.enumLabel('common:colors.', this.bank.raw_material_color)].filter(x => !!x).join(' '),
      purchase_id: this.bank.raw_material_purchase_id,
      allocation_quantity: allocation.quantity,
      remaining_quantity: allocation.remaining_quantity
    });
  }

  /** The baby cutting report of an allocation whose babies were just edited (not for demo customers). */
  open_cutting_report(allocation: Customer_Bank_Baby_Allocation, babies_cut: number) {
    if(this.customer.is_demo_customer) {
      return;
    }
    const open = (quotas: WorkQuota[]) => setTimeout(() => this.cutting_report_dialog.open({
      allocation_id: allocation.id,
      customer_code: this.customer.customer_code,
      purchase_id: this.bank.raw_material_purchase_id,
      allocation_quantity: allocation.quantity,
      current_remaining: allocation.remaining_quantity,
      babies_cut,
      quotas
    }), 0);
    // the quotas sent for work (an allocation that is not saved yet has none)
    if(allocation.id > 0) {
      this.reportsService.getQuotas(allocation.id).subscribe({ next: quotas => open(quotas), error: () => open([]) });
    } else {
      open([]);
    }
  }

  /** Sends a quota of tails of the allocation for work. */
  open_work_quota(allocation: Customer_Bank_Baby_Allocation) {
    this.work_quota_dialog.open({ allocation_id: allocation.id, max_tails: allocation.quantity });
  }

  save_customer(){
      this.customerService.saveCustomer(this.customer).subscribe(
        {
          next:(data) => { 
            //console.log("SAVED!!!"); console.dir(data["customer"]);
            this.customer = { ...data["customer"] };
            this.banks_baby_allocations = [...data["customer"]["banks_baby_allocations"]];
            this.babies = [... data["customer"]["babies"]];
            this.unsaved_changes = false;
            this.toastService.showSuccess(this.translation.t('common:status.saved'));
            this.customer_updated.emit(this.customer);
          },
          error:(error) => { this.toastService.showError(this.translation.t('customers:bank.toasts.pending_save_failed')); }
        });        

  }

  async delete_allocation(allocationId:number){
    let babiesCount = this.babies.filter(b => b.allocation_id == allocationId).length;
    if(babiesCount == 0){
      this.delete_allocation_confirmed(allocationId);
    }
    else {
      this.pendingAllocationIdAction = allocationId;

      const confirmation = await this.confirm_action.open_with_message({
        modalTitle: this.translation.t('customers:bank.dialogs.delete_title'),
        modalText: this.translation.t('customers:bank.dialogs.delete_text') + '<br/>' + this.translation.t('customers:bank.dialogs.delete_note'),
        btnYesIcon: this.faTrashCan,
        btnYesText: this.translation.t('common:actions.delete'),
        btnYesClass: "btn-danger"
      });

      if(confirmation && this.pendingAllocationIdAction != -999) {
        this.delete_allocation_confirmed(this.pendingAllocationIdAction);
        this.pendingAllocationIdAction = -999;
      }
    }
  }

  delete_allocation_confirmed(allocationId:number){
    let deleted = false;
    //delete all babies for this allocation
    let baby_index = 999;
    while (baby_index >= 0){
      baby_index = this.babies.findIndex(b => b.allocation_id == allocationId);
      if(baby_index >= 0){
        this.babies.splice(baby_index, 1);
        deleted = true;
      }
    }

    // (the material history of the deletion is recorded by the server, when the customer is saved)
    let allocation_index = this.banks_baby_allocations.findIndex(a => a.id == allocationId);
    if(allocation_index >= 0){
      //deleting
      this.banks_baby_allocations.splice(allocation_index, 1);
      if(this.tails_allocation_in_this_bank && allocationId == this.tails_allocation_in_this_bank.id){
        this.tails_allocation_in_this_bank = this.banks_baby_allocations.find(alloc => alloc.allocation_type == Bank_Allocation_Type.tails  && alloc.customer_bank_id == this.bank.id);
      }
      deleted = true;
    }

    if(deleted) {
      this.bank_changed.emit();
      this.recalculateBank();
      this.unsaved_changes = true;
    }
  }

recalculateBank(){
  this.bank.remaining_quantity = this.bank.quantity;
  let allocated = this.customer.banks_baby_allocations.filter(alloc => alloc.customer_bank_id == this.bank.id).reduce((acc, cur) => acc + cur.quantity, 0);
  this.bank.remaining_quantity -= allocated;
}

  /*
  bank 
    quantity
    remaining
  allocation
    quantity
  */
  async open_allocation_dialog(allocation_id: number) {
    this.allocation_dialog.is_demo_customer = this.customer.is_demo_customer;
    let allocation = this.banks_baby_allocations.find(a => a.id == allocation_id);
    if(allocation) {
      this.allocation_dialog.CurrentQuantity = allocation.quantity;
      this.allocation_dialog.MaxQuantity = allocation.quantity + this.bank.remaining_quantity;
      this.allocation_dialog.MinQuantity = this.allocation_cut(allocation);
    }
    else {
      if(this.bank.remaining_quantity <= 0 && !this.userInfo?.is_demo_customer) {

     await this.confirm_action.open_with_message({
          modalTitle: this.translation.t('customers:bank.dialogs.no_material_title'),
          modalText: this.translation.t('customers:bank.dialogs.no_material_text') + '<br/>' + this.translation.t('customers:bank.dialogs.no_material_note'),
          btnYesText: this.translation.t('customers:bank.dialogs.no_material_ok'),
          btnYesClass: "btn btn-warning m-auto",
          btnNoClass: "d-none",
          dialogIcon: this.faTriangleExclamation
        });
        return;
      }
      else {
        this.allocation_dialog.CurrentQuantity = 0;
        this.allocation_dialog.MaxQuantity = this.bank.remaining_quantity;
        this.allocation_dialog.MinQuantity = 0;
      }
    }
    this.allocation_dialog.dialogWrapper.modalTitle = (allocation_id == -999)? this.translation.t('customers:bank.dialogs.create_allocation') : this.translation.t('customers:bank.dialogs.manage_allocation');
    this.allocation_dialog.isNew = (allocation_id == -999);
    this.allocation_dialog.QuantityInBank = this.bank.quantity;
    this.allocation_dialog.RemainingInBank = this.bank.remaining_quantity;
    this.allocation_dialog.QuantityUnits = this.bank.raw_material_quantity_units;
    this.pendingAllocationIdAction = allocation_id;
    // an existing allocation opens with its own type (and keeps it when something was cut from it), a new one with the list's type, if any
    this.allocation_dialog.allocation_type = allocation ? allocation.allocation_type : Bank_Allocation_Type.babies;
    this.allocation_dialog.LockAllocationType = !!allocation && (this.allocation_dialog.MinQuantity > 0 || this.babies.some(b => b.allocation_id == allocation.id));
    if(this.banks_baby_allocation_type_filter){
      this.allocation_dialog.allocation_type = this.banks_baby_allocation_type_filter; //Object.keys(Bank_Allocation_Type)[Object.values(Bank_Allocation_Type).indexOf(this.banks_baby_allocation_type_filter)]

      //a.allocation_type==Object.keys(Bank_Allocation_Type)[Object.values(Bank_Allocation_Type).indexOf(Bank_Allocation_Type.tails)]
      this.allocation_dialog.LockAllocationType = true;
    }
    //bank.remaining_quantity
    this.allocation_dialog.open();
  }

  allocation_dialog_closed(currentQuantity: number, allocationType: Bank_Allocation_Type) {
    // (the material history of the change is recorded by the server, when the customer is saved)
    let allocation = this.banks_baby_allocations.find(a => a.id == this.pendingAllocationIdAction);
    if(allocation){
      const previous_quantity = allocation.quantity;
      const type_changed = allocation.allocation_type != allocationType;
      allocation.quantity = currentQuantity;
      allocation.allocation_type = allocationType;
      // what is left follows the change of the quantity (never below 0, never above the quantity)
      allocation.remaining_quantity = type_changed ? currentQuantity :
        Math.min(currentQuantity, Math.max(0, allocation.remaining_quantity + (currentQuantity - previous_quantity)));
    }
    else {
      this.banks_baby_allocations.push({
        id: this.newAllocationIdCounter,
        pre_save_id: 0,
        customer_bank_id: this.bank.id,
        quantity: currentQuantity,
        remaining_quantity: currentQuantity,
        allocation_type: allocationType,
        tails_in_orders: 0
      });
      this.newAllocationIdCounter--;
    }
    this.pendingAllocationIdAction = -999;
    this.bank_changed.emit();
    this.recalculateBank();
    this.unsaved_changes = true;
  }

  delete_bank(bank_id: number){
    const bankIndex = this.customer.banks.findIndex(b => b.id == bank_id);
    if(bankIndex >= 0) {
      this.bank_deleted.emit(this.customer.banks[bankIndex].raw_material_id);
      this.customer.banks.splice(bankIndex, 1);
    }
    this.unsaved_changes = true;
  }

  delete_baby(baby_id: number) {
    let babyIndex = this.babies.findIndex(b => b.id == baby_id);
    if(babyIndex >= 0)
    {
      let allocation_id = this.babies[babyIndex].allocation_id;
      this.babies.splice(babyIndex, 1);
      this.update_advisor_babies(allocation_id);
    }
    this.bank_changed.emit();
    this.recalculateBank();
    this.unsaved_changes = true;
  }

  expand_allocation_table(bank_allocation_id: number){
    let button = document.getElementById("allocation_collapse_Button" + bank_allocation_id);
    let table = document.getElementById("allocation_table" + bank_allocation_id);
    if(button && table){
      button.classList.remove("collapsed");
      button.setAttribute("aria-expanded", "true");
      table.classList.add("show");
    }
  }

  open_babies_dialog(bank_allocation_id: number, baby_length: number) {
    if ((!this.customer.is_demo_customer) &&(!this.userInfo || (!this.userInfo.area_permissions.find(p => p.area=='bank_baby_management' && p.permissions.indexOf('C') >= 0)))){
      return;
    }
    this.expand_allocation_table(bank_allocation_id);

    this.pendingBabyAppendAllocation = bank_allocation_id;
    const curr_baby = this.babies.find(b => 
      b.allocation_id == bank_allocation_id && b.length == baby_length
    );
    let babiesToEdit: { length: number; quantity: number }[] = [];
    this.babies_picker.dialogWrapper.btnSaveIcon = faSave;
    this.babies_picker.dialogWrapper.btnSaveClass = "btn-success";
    this.babies_picker.dialogWrapper.btnCancelText = this.translation.t('common:actions.cancel');
    //if(baby_length > 0) {
    babiesToEdit = this.babies
      .filter(b => b.allocation_id == bank_allocation_id)
      .map(b => ({ length: b.length, quantity: b.quantity }));
    this.babies_picker.babyEditMode = false;
    this.babies_picker.dialogWrapper.modalTitle = this.translation.t('customers:bank.dialogs.edit_babies');
    //}
    //else {
    //  this.babies_picker.babyEditMode = false;
    //this.babies_picker.dialogWrapper.modalTitle = "Add / Top-up babies";
    //}

    //(bank_allocation.quantity - ((babies | filter: "allocation_id" : bank_allocation.id) | sum: 'quantity')) |
    this.babies_picker.babies_data = babiesToEdit;
    this.babies_picker.highlighted_baby_length = baby_length;
    this.babies_picker.highlighted_baby_quantity = (curr_baby)? curr_baby.quantity : 0;

    this.babies_picker.dialogWrapper.open();
    this.babies_picker_open.emit();
  }

  append_baby(baby_info: { length: number; quantity: number }){
    //console.log("append_baby:"); console.dir(baby_info);
    let baby_to_modify = this.babies.find(b => b.allocation_id == this.pendingBabyAppendAllocation && b.length == baby_info.length);

    //edit mode:
    // find the baby
    // if found -> 
    //  if quantity is 0, and in_orders is 0 -> splice out
    //  if quantity is > 0 -> update the quanitty
    // if not found && quantity > 0->
    //    append new with quantity    
    if(this.babies_picker.babyEditMode){
      if(baby_to_modify){
        if(baby_info.quantity <= 0 && baby_to_modify.quantity_in_pending_orders <= 0) {
          let baby_index = this.babies.findIndex(b => b.allocation_id == this.pendingBabyAppendAllocation && b.length == baby_info.length);
          if(baby_index >= 0){
            this.babies.splice(baby_index, 1);
          }
        }
        else {
          baby_to_modify.quantity = baby_info.quantity;
        }
      }
      else {
        if(baby_info.quantity > 0) {
          this.babies.push({
            id: 0,
            allocation_id: this.pendingBabyAppendAllocation,
            length: baby_info.length,
            quantity: baby_info.quantity,
            quantity_in_pending_orders: 0
          });
        }
      }
    }

    //append mode
    else {
      //add mode
      // find the baby
      // if found -> 
      //  top up quantity
      // if not found
      //  append new with quantity
      if(baby_to_modify){
        baby_to_modify.quantity += baby_info.quantity;
      }
      else {
        this.babies.push({
          id: 0,
          allocation_id: this.pendingBabyAppendAllocation,
          length: baby_info.length,
          quantity: baby_info.quantity,
          quantity_in_pending_orders: 0
        });
      }      
    }
    this.unsaved_changes = true;
  }
  
  // the flow of material of the bank: to/from its purchase, and to/from its allocations
  openHistoryDialog(){
    this.history_dialog.open_flow('bank', this.bank.id, this.bank.raw_material_name, this.customer.name);
  }

  // the flow of material of an allocation: to/from its bank, and to the orders (babies and tails)
  openAllocationHistoryDialog(allocation_id: number){
    this.history_dialog.open_flow('allocation', allocation_id, this.bank.raw_material_name, '#' + allocation_id);
  }

  /** The allocations of the same bank and kind (babies / tails) that an allocation can be merged into */
  merge_targets(allocation: Customer_Bank_Baby_Allocation): Customer_Bank_Baby_Allocation[] {
    return this.banks_baby_allocations.filter(a =>
      a.customer_bank_id == allocation.customer_bank_id && a.id != allocation.id && a.allocation_type == allocation.allocation_type);
  }

  /**
   * Merges an allocation into another one (nothing is saved until the customer is):
   *  - the babies which are not in orders are added to the babies of the same length in the target (the ones in orders stay where they are);
   *  - the tails (the quantity and what remains of it) are added to the target: the tails of the babies that moved, and the remaining ones;
   *    the tails which are in orders stay.
   * An allocation left with nothing (no babies, no tails in orders, no tails) is deleted.
   */
  merge_allocation(source_id: number, target_id: number) {
    const source = this.banks_baby_allocations.find(a => a.id == source_id);
    const target = this.banks_baby_allocations.find(a => a.id == target_id);
    if(!source || !target || source === target) {
      return;
    }
    let moved_babies = 0;
    if(source.allocation_type == Bank_Allocation_Type.babies) {
      this.babies.filter(b => b.allocation_id == source.id).forEach(source_baby => {
        const free = Number(source_baby.quantity) || 0;
        if(free > 0) {
          const same_length = this.babies.find(b => b.allocation_id == target.id && b.length == source_baby.length);
          if(same_length) {
            same_length.quantity += free;
          }
          else {
            this.babies.push({ id: 0, allocation_id: target.id, length: source_baby.length, quantity: free, quantity_in_pending_orders: 0 });
          }
          source_baby.quantity = 0;
          moved_babies += free;
        }
      });
      // the babies which are not in orders and have nothing left are removed from the source
      for(let i = this.babies.length - 1; i >= 0; i--) {
        const b = this.babies[i];
        if(b.allocation_id == source.id && !(Number(b.quantity) > 0) && !(Number(b.quantity_in_pending_orders) > 0)) {
          this.babies.splice(i, 1);
        }
      }
      // the tails: those the moved babies were cut from, and the ones that remain
      const remaining = Number(source.remaining_quantity) || 0;
      const moved_tails = Math.min(Number(source.quantity) || 0, remaining + moved_babies);
      target.quantity = (Number(target.quantity) || 0) + moved_tails;
      target.remaining_quantity = (Number(target.remaining_quantity) || 0) + remaining;
      source.quantity = (Number(source.quantity) || 0) - moved_tails;
      source.remaining_quantity = 0;
    }
    else {
      // tails: the ones which can still be used move, the ones in orders stay
      const moved_tails = Number(source.remaining_quantity) || 0;
      target.quantity = (Number(target.quantity) || 0) + moved_tails;
      target.remaining_quantity = (Number(target.remaining_quantity) || 0) + moved_tails;
      source.quantity = (Number(source.quantity) || 0) - moved_tails;
      source.remaining_quantity = 0;
    }

    const nothing_left = !this.babies.some(b => b.allocation_id == source.id)
      && !(Number(source.tails_in_orders) > 0) && !(Number(source.quantity) > 0) && !(Number(source.remaining_quantity) > 0);
    if(nothing_left) {
      this.delete_allocation_confirmed(source.id);   // also marks the changes
    }
    else {
      this.babies = [...this.babies];
      this.bank_changed.emit();
      this.recalculateBank();
      this.unsaved_changes = true;
    }
    this.update_advisor_babies(target.id);
  }

  openAllocationMergeDialog(sourceAllocationId: number){
    this.pendingMergedSourceAllocationID = sourceAllocationId;
    this.allocation_picker.dialogWrapper.modalTitle = "<span class='icon-merge'></span> " + this.translation.t('customers:bank.dialogs.merge_title');
    this.allocation_picker.dialogWrapper.btnSaveClass = "d-none";
    const source = this.banks_baby_allocations.find(a => a.id == sourceAllocationId);
    this.allocation_picker.banks_baby_allocations = source ? this.merge_targets(source) : [];
    this.allocation_picker.open(sourceAllocationId);
  }

  async select_allocation(allocation: Customer_Bank_Baby_Allocation){
    //console.dir(this.bank);
    if(this.unsaved_changes){
      this.pendingAllocationIdAction = allocation.id;

      /*
<app-confirmation-dialog #save_before_select
  modalTitle="Save first!"
  modalText="Save changes to the bank before selecting this allocation!"
  [btnYesIcon]=faSave
  btnYesText="Save"
  btnYesClass="btn-success"
  btnNoClass="d-none"
/>      
      */
      const confirmed = await this.confirm_action.open_with_message({
        modalTitle: this.translation.t('customers:bank.dialogs.save_first_title'),
        modalText: this.translation.t('customers:bank.dialogs.save_first_text'),
        btnYesIcon: this.faSave,
        btnYesText: this.translation.t('common:actions.save'),
        btnYesClass: "btn-success",
        btnNoClass: "d-none"
      });
      if(confirmed) { 
        this.customerService.saveCustomer(this.customer).subscribe({
          next:(data) => { 
            //console.log("SAVED CUSTOMER !!"); console.dir(data["customer"]);
            //let alloc = this.banks_baby_allocations.find(alloc => alloc.id == this.pendingAllocationIdAction);
            //let pre_selected_allocation_id = 
            this.customer = { ...data["customer"] };
            this.banks_baby_allocations = [...data["customer"]["banks_baby_allocations"]];
            this.babies = [... data["customer"]["babies"]];
            this.unsaved_changes = false;
            this.customer_updated.emit(this.customer);
            let alloc = this.banks_baby_allocations.find(saved_alloc => saved_alloc.pre_save_id == this.pendingAllocationIdAction);

            this.pendingAllocationIdAction = -999;
            if(alloc){
              this.select_allocation_confirmed(alloc);
            }
            this.toastService.showSuccess(this.translation.t('customers:bank.toasts.allocation_saved'));
            this.allocation_picker.dialogWrapper.onCancel();
          },
          error:(error) => { 
            this.pendingAllocationIdAction = -999; 
            this.toastService.showError(this.translation.t('customers:bank.toasts.allocation_save_failed'));
            console.dir(error);
          }
        });
      }
    }
    else {
      this.select_allocation_confirmed(allocation);
    };
  }
  select_allocation_confirmed(allocation: Customer_Bank_Baby_Allocation){
    this.allocation_selected.emit(allocation);
  }

  update_advisor_babies(allocation_id:number){
    let origin_advisor = this.order_advisors.find((advisor: OrderAdvisorComponent) => {
      return advisor.wall_allocation?.id == allocation_id;
    });
    if(origin_advisor) {
      //console.log("updating the advisor");
      //console.dir(this.babies);
      origin_advisor.updateBabies(this.babies, this.babies);
    }
  }

  assistant_auto_add_babies(aggregatedBabies: any){
    console.log("assistant_auto_add_babies:");
    console.dir(aggregatedBabies);
    let changes_made = false;
    (aggregatedBabies.hat as aggregated_babies[]).forEach(baby_to_append => {
      if(baby_to_append.remaining > 0){  
        let wall_baby_with_same_length = this.babies.find(
          baby_in_customer_bank => 
            baby_in_customer_bank.length == baby_to_append.length && baby_in_customer_bank.allocation_id == aggregatedBabies.hat_alloc_id
        );
        if(wall_baby_with_same_length){
          wall_baby_with_same_length.quantity += baby_to_append.remaining;
          this.babies = this.babies.map(baby => baby.id == wall_baby_with_same_length.id? { ...baby, ...wall_baby_with_same_length}: baby)
        }
        else {
          this.babies = [...this.babies, {
            id: 0,
            allocation_id: aggregatedBabies.hat_alloc_id,
            length: baby_to_append.length,
            quantity: baby_to_append.remaining,
            quantity_in_pending_orders: 0
          }];
        }
        //alert("1");
        this.customer = {...this.customer, babies: [...this.babies]};
        changes_made = true;
      }
    });

   if(changes_made) {
      this.update_advisor_babies(aggregatedBabies.hat_alloc_id);
      this.bank_changed.emit();
      this.recalculateBank();
      this.babies_updated.emit(this.babies);
      this.unsaved_changes = true;

      // as after adding babies by hand: the cutting report (after the advisor dialog is gone)
      const edited_allocation = this.banks_baby_allocations.find(a => a.id == aggregatedBabies.hat_alloc_id);
      if(edited_allocation) {
        const babies_cut = (aggregatedBabies.hat as aggregated_babies[]).reduce((sum, b) => sum + Math.max(0, Number(b.remaining) || 0), 0);
        this.open_cutting_report(edited_allocation, babies_cut);
      }
    }
  }
}
