import { Component, ElementRef, OnInit, viewChild, ViewChild, inject } from '@angular/core';
import { FaIconComponent } from "@fortawesome/angular-fontawesome";
import { IconDefinition } from '@fortawesome/fontawesome-common-types';
import { faArrowLeft, faBasketShopping, faCheck, faTrash, faTriangleExclamation, faUser, faUserPlus, faX } from '@fortawesome/free-solid-svg-icons';
import { UsersService } from '../../../services/users.service';
import { ToastService } from '../../../services/toast.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountRequestDetails, Country, nameIdPair } from '../../../../types';
import { InfoService } from '../../../services/info.service';
import { DateStrPipe } from "../../../utils/pipes/date_pipe";
import { NgIf, NgForOf } from '@angular/common';
import { CustomerPickerComponent } from "../../customers/customer-picker/customer-picker.component";
import { FormsModule } from '@angular/forms';
import { NgSelectModule } from "@ng-select/ng-select";
import { ConfirmationDialogComponent } from "../../common/confirmation-dialog/confirmation-dialog.component";
import { environment } from '../../../../environments/environment';
import { UserTagComponent } from "../user-tag/user-tag.component";
import { Icon } from '@fortawesome/fontawesome-svg-core';
import { NavigatedMessageComponent } from '../../common/navigated-message/navigated-message.component';
import { StateService } from '../../../services/state.service';
import { ModalDialogComponent } from "../../common/modal-dialog/modal-dialog.component";
import { PageLoadingComponent } from "../../common/page-loading/page-loading.component";
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslationKey } from '../../../i18n/translation-keys';

@Component({
  selector: 'app-account-request-details',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, 
    FaIconComponent, DateStrPipe, NgIf, CustomerPickerComponent, FormsModule, NgSelectModule, ConfirmationDialogComponent,
    NgForOf, UserTagComponent, RouterLink,
    ModalDialogComponent,
    PageLoadingComponent
],
  templateUrl: './account-request-details.component.html',
  styleUrl: './account-request-details.component.scss'
})
export class AccountRequestDetailsComponent extends NavigatedMessageComponent implements OnInit {
  private translation = inject(TranslationService);
  private infoService = inject(InfoService);
  countries: Country[] = [];

  country_name(code?: string){
    return this.countries.find(country => country.code === code)?.name ?? code ?? '';
  }

  faUserPlus: IconDefinition = faUserPlus;
  faX: IconDefinition = faX;
  faCheck: IconDefinition = faCheck;
  faTrash: IconDefinition = faTrash;
  faTriangleExclamation: IconDefinition = faTriangleExclamation;
  faUser: IconDefinition = faUser;
  faArrowLeft: IconDefinition = faArrowLeft;
  faBasketShopping: IconDefinition = faBasketShopping;
  loading: boolean = false;
  private approval_instructions_key: TranslationKey | null = null;
  /** the instruction in the language in use: it follows a language change */
  get approval_instructions(): string { return this.approval_instructions_key ? this.translation.t(this.approval_instructions_key) : ""; }
  approve_btn_disabled = true;
  notify_requester_on_decline: boolean = true;
  message_to_requester_on_decline: string = "";
  @ViewChild("customer_picker") customer_picker!: CustomerPickerComponent;
  @ViewChild("chkCreateNewCustoemr") chkCreateNewCustoemr!: ElementRef;
  @ViewChild("confirm_action") confirm_action! :ConfirmationDialogComponent;
  // @ViewChild("confirm_approval_dialog") confirm_approval_dialog! :ConfirmationDialogComponent;
  // @ViewChild("confirm_deletion_dialog") confirm_deletion_dialog! :ConfirmationDialogComponent;
  // @ViewChild("error_dialog") error_dialog! :ConfirmationDialogComponent;
  @ViewChild("confirm_decline_dialog") confirm_decline_dialog! :ModalDialogComponent;

  //selectedCustomerIDs: number [] = [];
  request: AccountRequestDetails = {
    // details of this request
    id: 0,
    firstname: '',
    lastname: '',
    email: '',
    phone: '',
    details: '',
    request_date: new Date(),
    request_status: '',

    //approval details
    last_update: new Date(),
    approver_user_id: 0,
    approver_firstname: '',
    approver_lastnme: '',
    approver_photo_url: '',

    //approved account details
    approved_account_user_id: 0,
    user_firstname: '',
    user_lastname: '',
    user_photo_url: '',
    role: { name: '', id: 0 },
    customers: [],
    create_new_customer: false,
    is_demo_customer: false,
    address: '',
    business_name: ''
  };
  environment = environment;

  roles: nameIdPair[] = [];

  constructor(
    private usersService: UsersService, 
    toastService: ToastService, 
    activatedRoute: ActivatedRoute,
    router: Router,
    stateService: StateService) {
    super(toastService, stateService, router, activatedRoute);

    this.usersService.getRoles().subscribe({
      next: (r: nameIdPair[]) => { 
        console.log(r);
        this.roles = r
          //capitlalize
          .map(r => {return { id: r.id, name:  r.name ? r.name.charAt(0).toUpperCase() + r.name.substr(1).toLowerCase() : ''  }})
          //sort
          .sort((r1:nameIdPair, r2:nameIdPair)=>{ return r1.name.localeCompare(r2.name) }) ; 
      },
      error: (error:any) => { console.log("Error fetching roles: " + error) }
    });
  }

  ngOnInit() {
    this.infoService.getCountries().subscribe({ next: countries => this.countries = countries });
    if(this.activatedRoute.snapshot.queryParamMap.has('id')) {
      const id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));
      this.getAccountRequestDetails(id);
    }
  }

  async getAccountRequestDetails(id: number) {
    this.loading = true;
    this.usersService.getAccountRequestDetails(id).subscribe({
      next: (req: AccountRequestDetails) => {
        this.request = req;
        console.dir(req);
        this.loading = false;
        this.set_instructions_and_approval_btn_status();
      },
      error: async (error: any) => {
        this.toastService.showError(error.error.message);
        await this.confirm_action.open_with_message({
          modalText: this.translation.t('users:requests.fetch_error') + '<br/>' + error.error.message,
          modalTitle: this.translation.t('users:requests.error_title'),
          btnYesText: this.translation.t('users:requests.back_to_list'),
          btnYesClass: 'btn-warning',
          btnYesIcon: faArrowLeft,
          btnNoClass: 'd-none'
        });
        this.go_to_account_requests();
        this.loading = false;
      }
    });
  }

  role_selected(role: nameIdPair){
    if(role) {
      this.request.role = role;
    }
    else {
      this.request.role = { id:0, name: '' };
    }
    this.set_instructions_and_approval_btn_status();
  }

  set_instructions_and_approval_btn_status(){
    console.log("selected role: "); console.dir(this.request.role);
    this.approval_instructions_key = null;
    this.approve_btn_disabled = false;
    if(!this.request || !this.request.role || this.request.role.id <= 0){
      this.approval_instructions_key = 'users:invite.approval_role';
      this.approve_btn_disabled = true;
    }
    else {
      if(this.request.role.name.toLowerCase() == 'customer' && this.request.customers && this.request.customers.length == 0 && this.chkCreateNewCustoemr && this.chkCreateNewCustoemr.nativeElement && !this.chkCreateNewCustoemr.nativeElement.checked) {
        this.approval_instructions_key = 'users:invite.approval_customer';
        this.approve_btn_disabled = true;
      }
    }
  }

  async confirm_approval(){
    const is_admin = (this.request.role.name.toLowerCase() == 'administrator');

    let role_name = (['a','e','i','o','u'].indexOf(this.request.role.name.toLowerCase()[0]) == 0)? "an" : "a" +
      ((is_admin)? 
        `<span class='text-danger'> ${this.request.role.name.toLowerCase()}<span>` :
        ` ${this.request.role.name.toLowerCase()}`);

    const confirmed = await this.confirm_action.open_with_message({
      modalText: this.translation.t('users:requests.approve_text', { role: this.translation.enumLabel('users:roles.', role_name) }),
      modalTitle: this.translation.t('users:requests.approve_title'),
      btnYesText: this.translation.t('users:requests.approve_yes'),
      btnNoText: this.translation.t('common:actions.cancel'),
      btnYesIcon: faCheck,
      btnYesClass: 'btn-success',
      dialogIcon: (is_admin)? faTriangleExclamation : faUser,
      dialogIconClass: (is_admin)? "text-warning" : ""
    });
    if(confirmed){
    this.usersService.approveAccountRequest(this.request).subscribe({
      next: (result: any) => { this.navigateWithToastMessage("users/account_requests", "Request approved successfully", false); /*this.toastService.showSuccess(result); console.dir(result);*/ },
      error: (error: any) => { this.toastService.showError(error.error.message); console.dir(error); }
    });
  }
  }

  go_to_orders(customer_id: number, customer_name: string){    
    this.router.navigate(['/inventory/customer/orders'], {
      queryParams: {
        customer_id: customer_id
      },
      state: {
        info: {
          customer_name: customer_name,
          back_to_link: '/inventory/customers',
          back_to_text: this.translation.t('customers:list.back_to_list')
        }
      },
    });
  }

  async deleteRequest(){
    const confirmed = await this.confirm_action.open_with_message({
      modalText: this.translation.t('users:requests.delete_text'),
      modalTitle: this.translation.t('users:requests.delete_title'),
      btnYesText: this.translation.t('common:actions.delete'),
      btnNoText: this.translation.t('common:actions.cancel'),
      btnYesIcon: faTrash,
      btnYesClass: 'btn-danger'
    });
    if(confirmed){
      this.usersService.deleteAccountRequest(this.request.id).subscribe({
        next: (response: boolean) => {
          this.navigateWithToastMessage('users/account_requests', this.translation.t('users:requests.deleted'), false);
        },
        error: (err: any) => {
          this.toastService.showError(err.error["message"]);
        }
      });
    }
  }

  reset_decline_dialog(){
    this.notify_requester_on_decline = true;
    this.message_to_requester_on_decline = "";
  }

  confirm_decline(){
    this.reset_decline_dialog();
    this.confirm_decline_dialog.open();
  }

  confirm_decline_confirmed() {
    this.usersService.declineAccountRequest(this.request.id, this.notify_requester_on_decline, this.message_to_requester_on_decline).subscribe({
      next: (response: boolean) => {
        //this.navigateWithToastMessage('users/account_requests', this.translation.t('users:requests.declined'), false);
        this.reloadTheSamePageWithToastMessage(this.translation.t('users:requests.declined'), false);
      },
      error: (err: any) => {
        this.toastService.showError(err.error["message"]);
      }
    });
  }

  go_to_account_requests(){
    this.router.navigate(['users/account_requests']);
  }
}
