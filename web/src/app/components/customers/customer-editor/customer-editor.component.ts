import { AfterViewInit, Component, DestroyRef, ElementRef, inject, OnInit,QueryList,ViewChild, ViewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { Customer, PendingCustomerInfo, Allocation_Baby, TransactionType, nameIdPair, RawMaterialBasicDetails } from '../../../../types';
import { Router, RouterModule } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { NgSelectComponent, NgSelectModule } from '@ng-select/ng-select';
import { DateStrPipe } from '../../../utils/pipes/date_pipe';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faSave, faTrashAlt, faTimesCircle, IconDefinition, faArrowLeft, faMoneyCheckDollar, faTriangleExclamation, faCalculator, faFlask, faBroom } from '@fortawesome/free-solid-svg-icons';
import { ConfirmationDialogComponent } from "../../common/confirmation-dialog/confirmation-dialog.component";
import { AutocompleteLibModule } from 'angular-ng-autocomplete';
import { ToastService } from '../../../services/toast.service';
import { CustomersService } from '../../../services/customers.service';
import { HasUnsavedChanges } from '../../../guards/unsaved-changes-guard';
import { Observable, tap } from 'rxjs';
import { CustomerBanksTableComponent } from '../customer-banks-table/customer-banks-table.component';
import { HatsCalculatorDialogComponent } from '../hats-calculator-dialog/hats-calculator-dialog.component';
import { StateService } from '../../../services/state.service';
import { UnsavedNavigationConfirmationService } from '../../../services/unsaved-navigation-confirmation.service';
import { UnsavedChangesDialogComponent } from "../../common/unsaved-changes-dialog/unsaved-changes-dialog.component";
import { UsersService } from '../../../services/users.service';
import { HasPermissionPipe } from '../../../utils/pipes/has-permission.pipe';
import { NavigatedMessageComponent } from '../../common/navigated-message/navigated-message.component';
import { RawMaterialsService } from '../../../services/raw-materials.service';
import { KnifePickerComponent } from "../../wings/knife-picker/knife-picker.component";
import { SaveChangesButtonComponent } from "../../common/save-changes-button/save-changes-button.component";
import { NumericInputDirective } from "../../../utils/directives/auto-numeric.directive";
import { WingsTableComponent } from "../../wings/wings-table/wings-table.component";
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslationKey } from '../../../i18n/translation-keys';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { BackupService } from '../../../services/backup.service';
import { CustomerInfoDialogComponent } from '../customer-info-dialog/customer-info-dialog.component';

import { AddressFieldsComponent } from '../../common/address-fields/address-fields.component';

@Component({
  selector: 'app-customer-editor',
  standalone: true,
  imports: [TranslateEnumPipe, RouterModule, FormsModule, NgSelectModule, DateStrPipe,
    FaIconComponent, NgIf, NgFor, ConfirmationDialogComponent, AutocompleteLibModule,
    CustomerBanksTableComponent, HatsCalculatorDialogComponent,
    UnsavedChangesDialogComponent, ModalDialogComponent, HasPermissionPipe, AsyncPipe, KnifePickerComponent, AddressFieldsComponent, SaveChangesButtonComponent, NumericInputDirective, WingsTableComponent, DecimalPipe, TranslatePipe, CustomerInfoDialogComponent],
  templateUrl: './customer-editor.component.html',
  styleUrl: './customer-editor.component.scss'
})
export class CustomerEditorComponent extends NavigatedMessageComponent implements OnInit, AfterViewInit, HasUnsavedChanges {

  public customerItem : Customer = {
    id: 0,
    name: '',
    business_name: '',
    email: '',
    phone: '',
    tax_id: '',
    created_at: new Date(),
    updated_at: new Date(),
    created_by: 0,
    updated_by: 0,
    banks: [],
    banks_baby_allocations: [],
    babies: [],
    customer_code: '',
    order_seq_number: 0,
    allow_calculation_advisor: undefined,
    is_demo_customer: false,
    knives: [],
    default_mayler_width: null,
    default_num_of_wings_per_hat: null,
    is_disabled: false
  }

  private translation = inject(TranslationService);

  private title_key: TranslationKey = 'customers:editor.title_create';
  /** the title in the language in use: it follows a language change */
  get title(): string { return this.translation.t(this.title_key); }
  newCustomerMode: boolean = true;
  faSave: IconDefinition = faSave;
  faTrashAlt:IconDefinition = faTrashAlt;
  faTimesCircle:IconDefinition = faTimesCircle;
  faArrowLeft: IconDefinition = faArrowLeft;
  faMoneyCheckDollar: IconDefinition = faMoneyCheckDollar;
  faTriangleExclamation: IconDefinition = faTriangleExclamation;
  faCalculator: IconDefinition = faCalculator;
  faFlask: IconDefinition = faFlask;
  faBroom: IconDefinition = faBroom;
  is_new_customer: Boolean = true;
  banks_loaded_quantities: any[] = [];
  raw_materials_list: RawMaterialBasicDetails[] = [];
  raw_materials_info: RawMaterialBasicDetails[] = [];
  selected_raw_material_id: number | null = null;
  is_current_user_demo_customer: boolean = false;
  purchase_counter = -1;
  new_banks_added = false;

  mayler_thickness_options: number[] = [0.15, 0.17, 0.20];
  default_mayler_thickness = 0.17;
  default_num_of_wings_per_hat = 45;

  // for opening the unsave changes dialog
  private confirmResult: boolean | null = null;
  private modalSubscription: any; // Track the subscription

    user$ = this.usersService.user$.pipe(
      tap(user => {
        if (user) {
          this.is_current_user_demo_customer = user.is_demo_customer;
        }
      })
    );

  //@ViewChild("materialName", { read: ElementRef }) materialName!: ElementRef;
  @ViewChild("customerName", { read: ElementRef }) customerName! :ElementRef;
  @ViewChild('customer_form') customer_form!: NgForm;
  @ViewChild('delete_confirmation') delete_confirmation!: ConfirmationDialogComponent;
  @ViewChild('disable_customer_dialog') disable_customer_dialog!: ModalDialogComponent;
  // the message typed in the dialog that asks to disable the customer
  disable_message: string = '';
  @ViewChild('clean_up_dialog') clean_up_dialog!: ModalDialogComponent;
  // the clean up: what to clean (banks include their allocations), and whether to download a backup first
  clean_up_orders: boolean = false;
  clean_up_allocations: boolean = false;
  clean_up_banks: boolean = false;
  clean_up_backup: boolean = true;
  clean_up_save_on_server: boolean = false;
  cleaning_up: boolean = false;
  @ViewChild('unsaved_changes_dialog') unsaved_changes_dialog!: UnsavedChangesDialogComponent;
  @ViewChild('hats_calculator') hats_calculator!: HatsCalculatorDialogComponent;
  @ViewChild("btn_save", { read: ElementRef }) btn_save!: ElementRef;
  @ViewChild("raw_material_select") raw_material_select!: NgSelectComponent;
  @ViewChildren('customer_banks_tables') customer_banks_tables!: QueryList<CustomerBanksTableComponent>;
 
  private destroyRef = inject(DestroyRef);

  constructor(
    private customersService: CustomersService, 
    private rawMaterialsService: RawMaterialsService,
    activatedRoute: ActivatedRoute,
    private unsavedNavigationConfirmationService: UnsavedNavigationConfirmationService,
    private usersService: UsersService,
    private backupService: BackupService,
    toastService: ToastService,
    stateService: StateService,
    router: Router
    ) { 
      super(toastService, stateService, router, activatedRoute);

      this.rawMaterialsService.getRawMaterialBasicDetails(0).subscribe({
        next: (raw_materials: RawMaterialBasicDetails[]) => {
          this.raw_materials_info = raw_materials;
          raw_materials.forEach(m => this.insert_material_to_selector(m.id));
        },
        error: (error) => { console.log(error); }
      });      
  }

  insert_material_to_selector(raw_material_id: number){
    const raw_material = this.raw_materials_info.find(m => m.id == raw_material_id);
    if(!raw_material || this.raw_materials_list.some(m => Number(m.id) === Number(raw_material_id))){
      return;
    }

    this.raw_materials_list = [
      ...this.raw_materials_list,
      { 
        id: raw_material.id, name: 
        raw_material.name, 
        color: raw_material.color, 
        allow_shortening_babies_in_pairs: raw_material.allow_shortening_babies_in_pairs,
        is_usable_for_h_material: raw_material.is_usable_for_h_material,
        has_banks_for_current_customer: raw_material.has_banks_for_current_customer
      }
    ].sort((a, b) => a.name.localeCompare(b.name));
  }

  bankOfRawMaterialAdded(raw_material_id: number){
    this.raw_materials_list = this.raw_materials_list.filter(m => Number(m.id) !== Number(raw_material_id));
  }

  bankDeleted(bank_id: number){
    this.insert_material_to_selector(bank_id);
    this.recalculateBanks();
  }

  customer_updated(customer: Customer){
    this.customerItem = {...customer};
    this.recalculateBanks();
  }
  
  hasUnsavedChanges(): Observable<boolean> | Promise<boolean> | boolean {
    return this.unsavedNavigationConfirmationService.handle({
      hasChanges: () =>
        !this.customer_form.pristine || this.customerBanksHaveUnsavedChanges,

      saveFn: () => this.customersService.saveCustomer(this.customerItem),

      confirmationDialog: this.unsaved_changes_dialog
    });
  }

  get customerBanksHaveUnsavedChanges(): boolean {
    return this.customer_banks_tables && this.customer_banks_tables.some(t => t.unsaved_changes);
  }

  ngOnInit(): void {
    //console.log("customer editor init with query params:"); console.dir(this.activatedRoute.snapshot.queryParamMap);
    this.is_new_customer = !this.activatedRoute.snapshot.queryParamMap.has('id');
    //console.dir(this.activatedRoute.snapshot.queryParamMap);
    if(!this.is_new_customer)
    {
      this.title_key = 'customers:editor.title_edit';
      this.newCustomerMode = false;
      const id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));
      this.getCustomer(id);
    }
    else {
      // ends with the page (it would otherwise keep loading after leaving it, e.g. when signing out)
      this.usersService.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (loggedInUser)=> {
        if(loggedInUser && loggedInUser.is_demo_customer){
          this.title_key = 'customers:editor.title_demo';
          this.getDemoCustomerByUserId(loggedInUser.id);
        }
      }
      });
    }
  }

  materialPicked(raw_material: number | string | nameIdPair | null | undefined){
    if(raw_material == null){
      return;
    }

    const raw_material_id = typeof raw_material === 'object' ? Number(raw_material.id) : Number(raw_material);
    if(Number.isNaN(raw_material_id)){
      return;
    }
    const selected_raw_material = this.raw_materials_info.find(m => Number(m.id) === raw_material_id);

    this.raw_materials_list = this.raw_materials_list.filter(m => Number(m.id) !== raw_material_id);
    this.selected_raw_material_id = null;
    this.raw_material_select.handleClearClick();

    this.customerItem.banks.push({
      raw_material_name: selected_raw_material!.name,
      raw_material_color: selected_raw_material!.color,
      raw_material_quantity_units: 'units',
      allow_shortening_babies_in_pairs: selected_raw_material!.allow_shortening_babies_in_pairs,
      is_material_usable_for_h_material: selected_raw_material!.is_usable_for_h_material,
      pre_save_id: 0,
      id: 0,
      customer_id: this.customerItem.id,
      raw_material_id: selected_raw_material!.id,
      quantity: 1000000,
      remaining_quantity: 1000000,
      raw_material_purchase_id: 0,
    });
    this.new_banks_added = true;
  }

  @ViewChild('info_dialog') info_dialog!: CustomerInfoDialogComponent;

  /** The details the customer is expecting, filled in from the notice on this page. */
  open_customer_info_dialog() {
    const { id, name, business_name, tax_id, email, phone, address, city, state, postal_code, country } = this.customerItem;
    this.info_dialog.open({ id, name, business_name, tax_id, email, phone, address, city, state, postal_code, country });
  }

  customer_info_saved(info: PendingCustomerInfo) {
    // reloading would lose other changes on the page, so then only what was saved is put in
    if(!this.customer_form.pristine || this.customerBanksHaveUnsavedChanges || this.new_banks_added) {
      const { id, ...details } = info;
      Object.assign(this.customerItem, details, { expecting_customer_info_from_user: false });
    }
    else {
      this.getCustomer(this.customerItem.id);
    }
  }

  getCustomer(id: number){
    this.customersService.getCustomer(id).subscribe(
    {
      next: (customer: Customer) => {
        if(customer.is_demo_customer){
          this.title_key = 'customers:editor.title_demo';
        }
        //failed to fetch material with ID, returned an empty object
        if(Object.keys(customer).length == 0) {
          this.gotoCustomersList(this.translation.t('customers:editor.errors.not_found', { id }), true);
          return;
        }

        this.customerItem = customer;
        this.cacheCustomerBanksInitialData();
        this.recalculateBanks();
        this.new_banks_added = false;
        //console.log(customer);
      },
      error: (error) => {
        console.log(error);
      }
    })
  }

  getDemoCustomerByUserId(user_id: number){
    this.customersService.getDemoCustomerByUserId(user_id).subscribe(
    {
      next: (customer: Customer) => {
        /*
        if(Object.keys(customer).length == 0) {
          // no demo customer for this user, stay in new customer mode
          return;
        }
        */
        this.customerItem = customer;
        this.cacheCustomerBanksInitialData();
        this.recalculateBanks();
      },
      error: (error) => {
        console.log(error);
      }
    });
  }

  cacheCustomerBanksInitialData() {
    if(this.banks_loaded_quantities.length == 0 && this.customerItem.banks_baby_allocations.length > 0){
      this.banks_loaded_quantities = this.customerItem.banks_baby_allocations.map((a => ({
        allocation_id: a.id,
        bank_id: a.customer_bank_id,
        quantity: a.quantity
      })));
    }
  }

  save()
  {
    this.customer_form.form.markAllAsTouched();
    if(this.customer_form.form.valid)
    {
      this.customer_form.form.markAsPristine();
      this.saveCustomer();
    }
    else
    {
      let form = document.getElementById('raw_material_form');
      if(form){
        form.childNodes[0]
        let firstInvalidControl = form.getElementsByClassName('ng-invalid')[0];
        firstInvalidControl.classList.remove("ng-invalid");
        firstInvalidControl.scrollIntoView();
        (firstInvalidControl as HTMLElement).focus();
        firstInvalidControl.classList.add("ng-invalid");
      }
      this.toastService.showError(this.translation.t('customers:editor.errors.fill_mandatory'));
    }
  }

  processBankHistoryChanges(){
    this.customerItem.banks.forEach(bank => {
      let allocations_for_this_bank = this.customerItem.banks_baby_allocations.filter(alloc => alloc.customer_bank_id == bank.id);
      let initial_allocations_for_this_bank = this.banks_loaded_quantities.filter(alloc => alloc.bank_id == bank.id);

      let before_bank_quantities =  initial_allocations_for_this_bank.reduce((acc, alloc) => acc + alloc.quantity, 0);
      let after_bank_quantities =  allocations_for_this_bank.reduce((acc, alloc) => acc + alloc.quantity, 0);
      let diff = after_bank_quantities - before_bank_quantities;
      let bank_quantity = bank.quantity + diff;

      let new_allocations = allocations_for_this_bank.filter(alloc => (alloc.customer_bank_id == bank.id) &&  (initial_allocations_for_this_bank.findIndex(init => init.allocation_id == alloc.id ) < 0));
      let changed_allocations = allocations_for_this_bank.filter(alloc => initial_allocations_for_this_bank.findIndex(init => init.allocation_id == alloc.id) < 0);
    });
  }
  
  createHistoryRecord(
    raw_material_name: string, 
    transaction_type: TransactionType, 
    transaction_quantity: number,
    raw_material_id:number,
    bank_id:number, 
    allocation_id:number,
    bank_quantity:number) {
  }

  saveCustomer(navigate_after_save: boolean = true)
  {
    console.log(this.btn_save);
    this.btn_save?.nativeElement.classList.add("disabled");
    //console.log("saving customer:");
    //console.dir(this.customerItem);
    this.customersService.saveCustomer(this.customerItem).subscribe(
    {
      next:(data) => { 
        console.log("SAVED CUSTOMER !!!"); console.dir(data["customer"]);
        this.customer_form.form.markAsPristine();
        this.customer_banks_tables.forEach(b => { b.unsaved_changes = false });
        this.btn_save?.nativeElement.classList.remove("disabled"); 
        if(!this.is_current_user_demo_customer && navigate_after_save){
          this.gotoCustomersList(data['message'], false);
        }
        else {
          if(Number(this.activatedRoute.snapshot.queryParamMap.get('id'))){
            this.reloadTheSamePageWithToastMessage(data["message"], false);
          }
          else {
            this.reloadTheSamePageWithToastMessage(data["message"], false, { id: data["customer"].id });
            this.toastService.showSuccess(data["message"]);
          }
          Object.assign(this.customerItem, data["customer"]);
        }
        this.new_banks_added = false;
      },//this.getRawMaterials(this.current_page); },
      error:(error) => { 
        //console.log("ERRRR:"); console.dir(error.error.message);
        this.btn_save?.nativeElement.classList.remove("disabled"); 
        // a refused deletion says why
        this.toastService.showError((error.status === 409 && error.error?.message) || this.translation.t('customers:editor.errors.save_failed'));
        //this.gotoCustomersList(error, true); 
      }
    });
  }


  gotoCustomersList(textInfo: string = '', isError: boolean = false) {
    console.dir(this.customerItem);
    if(this.is_current_user_demo_customer){
      this.navigateWithToastMessage("", textInfo, isError);
    }
    else {
      this.navigateWithToastMessage("inventory/customers", textInfo, isError);
    }
  }

  async confirm_delete() {
    const confirmed = await this.delete_confirmation.open_with_message({
      modalText: this.translation.t('customers:editor.dialogs.delete_text', { name: this.customerItem.name }),
      modalTitle: this.translation.t('customers:editor.dialogs.delete_title'),
      btnYesIcon: this.faTrashAlt,
      btnYesText: this.translation.t('customers:editor.dialogs.delete_yes'),
      btnYesClass: "btn-danger"
    });
    if(confirmed) {
      this.customersService.deleteCustomer(this.customerItem.id).subscribe(
        {
          next:(data) => {
            this.gotoCustomersList(data['message'], false);
          }
        });
    }
  }

  ngAfterViewInit() {
  }

  phoneChanged (event: Event) {
    const inputElement = event.target as HTMLInputElement;
    const allowedPattern = /^[0-9]*$/;

    // Only allow characters that match the allowed pattern
    if (!allowedPattern.test(inputElement.value)) {
      inputElement.value = inputElement.value.replace(/[^0-9\-\+\(\)\ ]/g, ''); // Remove invalid characters
    }
  }

  recalculateBanks(){
    //let totalQuantity = this.banks.reduce((acc, cur) => acc + cur.quantity, 0);
    this.customerItem.banks.forEach(bank => {
      bank.remaining_quantity = bank.quantity;
      let allocated = this.customerItem.banks_baby_allocations.filter(alloc => alloc.customer_bank_id == bank.id).reduce((acc, cur) => acc + cur.quantity, 0);
      bank.remaining_quantity -= allocated;
    });
  }

  customer_bank_babies_updated(newBabies: Allocation_Baby[]){
    //alert("2");
    this.customerItem.babies = (JSON.parse(JSON.stringify(newBabies)));
    this.recalculateBanks();
  }

  get can_calculate_order(): boolean { return this.usersService.can_calculate_order; }

  openHatsCalculator() {
    if(!this.can_calculate_order) {
      return;
    }
    if(!this.activatedRoute.snapshot.queryParamMap.has('id') && this.customerItem && this.customerItem.id){
      this.router.navigate(['/inventory/customer/hat-calculator'], {
        queryParams: {
          "id": this.customerItem.id
      }
    });
    }
    else {
      this. router.navigate(['/inventory/customer/hat-calculator'], {queryParamsHandling:'preserve'});
    }
    /*
    this.hats_calculator.customer = this.customerItem;
    this.hats_calculator.dialog.btnSaveClass="d-none" ;
    this.hats_calculator.dialog.btnCancelClass="btn-primary m-auto";
    this.hats_calculator.dialog.modalTitle="<span class='icon-calculator1'></span> Hats Calculator";
    this.hats_calculator.dialog.modalSize="xl";
    this.hats_calculator.banks = this.customerItem.banks;
    this.hats_calculator.banks_baby_allocations = this.customerItem.banks_baby_allocations;
    this.hats_calculator.babies = this.customerItem.babies;
    this.hats_calculator.open();
    */
  }

  toggleDefaultMayler(checked: boolean) {
    this.customerItem.default_mayler_width = checked ? this.default_mayler_thickness : null;
  }

  toggleDefaultWingsPerHat(checked: boolean) {
    this.customerItem.default_num_of_wings_per_hat = checked ? this.default_num_of_wings_per_hat : null;
  }

  /** The disable switch was changed: disabling asks to confirm (with a message for the customer's users); enabling clears the message. */
  verify_customer_cancellation() {
    if(!this.customerItem.is_disabled) {
      this.customerItem.disabled_customer_message = null;
      return;
    }
    this.disable_message = this.customerItem.disabled_customer_message ?? '';
    this.disable_customer_dialog.open();
  }

  disable_confirmed() {
    this.customerItem.disabled_customer_message = this.disable_message.trim() || null;
    this.customer_form.form.markAsDirty();
  }

  disable_cancelled() {
    this.customerItem.is_disabled = false;
  }

  /** The details of the customer (name, business name, tax id, email, phone) and its code have areas of their own: seen (R) and changed (U) separately. */
  get can_see_details(): boolean { return this.usersService.can('R', 'customer_details'); }
  get can_edit_details(): boolean { return this.usersService.can('U', 'customer_details') || !!this.is_new_customer; }
  get can_see_code(): boolean { return this.usersService.can('R', 'customer_code'); }
  /** The wings of the customer (their section) are only for users who may see wings. */
  get can_see_wings(): boolean { return this.usersService.can('R', 'wings', 'wings_through_orders'); }
  get can_edit_code(): boolean { return this.usersService.can('U', 'customer_code'); }

  /** The user can only change the babies (not the customer, its banks and allocations): the details are read-only, and the save is of the babies only. */
  get babies_only_mode(): boolean {
    return !this.is_new_customer && !this.customerItem.is_demo_customer && this.usersService.is_babies_only_user();
  }

  /** Backups can be created by the user. */
  get can_create_backup(): boolean {
    return this.usersService.does_user_have_access_to_area(this.usersService.currentUserValue, [{ area: 'backup', permission: 'C' }]);
  }

  /** The allocations of a bank are cleaned up with it. */
  clean_up_banks_changed() {
    if(this.clean_up_banks) {
      this.clean_up_allocations = true;
    }
  }

  get clean_up_nothing_selected(): boolean {
    return !this.clean_up_orders && !this.clean_up_allocations && !this.clean_up_banks;
  }

  open_clean_up_dialog() {
    if(this.clean_up_nothing_selected) {
      return;
    }
    this.clean_up_dialog.open();
  }

  /** Creates a backup of the system (the same as the backup page): downloaded, saved on the server, or both. Resolves with false when it failed. */
  private download_backup(download: boolean, save_on_server: boolean): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      this.backupService.getBackup(true, true, download, save_on_server).subscribe({
        next: (response) => {
          if(download) {
            const filename = this.backupService.extractFilename(response.headers.get('Content-Disposition')) || 'backup_file';
            const url = window.URL.createObjectURL(new Blob([response.body!], { type: response.body!.type }));
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            window.URL.revokeObjectURL(url);
          }
          resolve(true);
        },
        error: () => resolve(false)
      });
    });
  }

  /** Confirmed: the backup is downloaded first (if the user chose it, and is permitted), and then the clean up takes place. */
  async clean_up_confirmed() {
    this.cleaning_up = true;
    if((this.clean_up_backup || this.clean_up_save_on_server) && this.can_create_backup) {
      if(!await this.download_backup(this.clean_up_backup, this.clean_up_save_on_server)) {
        this.toastService.showError(this.translation.t('customers:editor.clean_up.backup_failed'));
        this.cleaning_up = false;
        return;
      }
    }
    this.customersService.cleanUpCustomer(this.customerItem.id, {
      orders: this.clean_up_orders,
      allocations: this.clean_up_allocations || this.clean_up_banks,
      banks: this.clean_up_banks
    }).subscribe({
      next: (data) => {
        this.toastService.showSuccess(data['message']);
        this.clean_up_orders = this.clean_up_allocations = this.clean_up_banks = false;
        this.cleaning_up = false;
        this.getCustomer(this.customerItem.id);
      },
      error: (error) => {
        this.toastService.showError(error?.error?.message || this.translation.t('customers:editor.clean_up.failed'));
        this.cleaning_up = false;
      }
    });
  }
}
