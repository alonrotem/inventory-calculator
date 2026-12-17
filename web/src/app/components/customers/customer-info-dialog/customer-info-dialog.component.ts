import { AfterViewInit, Component, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { catchError, distinctUntilChanged, EMPTY, map, of, switchMap } from 'rxjs';
import { ModalDialog, PendingCustomerInfo } from '../../../../types';
import { ModalContentDirective } from '../../common/directives/modal-content.directive';
import { MODAL_OBJECT_EDITOR } from '../../common/directives/modal-object-editor.token';
import { DialogClosingReason, ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { CustomersService } from '../../../services/customers.service';
import { UsersService } from '../../../services/users.service';
import { ToastService } from '../../../services/toast.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { AddressFieldsComponent } from '../../common/address-fields/address-fields.component';

/**
 * Asks a user for the details of their customer, when an admin requested that while inviting or approving them.
 * It opens by itself once the user is logged in. "Later" closes it until the next login.
 * With auto_open off it only opens by open(), e.g. from the customer's page.
 */
@Component({
  selector: 'app-customer-info-dialog',
  standalone: true,
  imports: [TranslatePipe, FormsModule, ModalContentDirective, ModalDialogComponent, AddressFieldsComponent],
  templateUrl: './customer-info-dialog.component.html',
  providers: [{
    provide: MODAL_OBJECT_EDITOR,
    useExisting: CustomerInfoDialogComponent
  }]
})
export class CustomerInfoDialogComponent implements ModalContentDirective, ModalDialog, AfterViewInit {
  /** Set by "Later", removed on logout. */
  private static readonly POSTPONED_KEY = 'customer_info_postponed';

  @Input() auto_open = true;
  @Output() details_saved = new EventEmitter<PendingCustomerInfo>();

  @ViewChild('customer_info_dialog') dialogWrapper!: ModalDialogComponent;
  @ViewChild('info_form') info_form?: NgForm;

  info: PendingCustomerInfo = { id: 0, name: '', business_name: '', tax_id: '', email: '', phone: '' };
  saving = false;
  private saved = false;

  editedObject = null;
  close: EventEmitter<any> = new EventEmitter<any>();

  constructor(
    private usersService: UsersService,
    private customersService: CustomersService,
    private toastService: ToastService,
    private translation: TranslationService
  ) { }

  ngAfterViewInit() {
    if (!this.auto_open) {
      return;
    }
    this.usersService.user$.pipe(
      map(user => user?.id ?? 0),
      distinctUntilChanged(),
      switchMap(user_id => {
        if (user_id <= 0) {
          localStorage.removeItem(CustomerInfoDialogComponent.POSTPONED_KEY);
          return EMPTY;
        }
        if (localStorage.getItem(CustomerInfoDialogComponent.POSTPONED_KEY)) {
          return EMPTY;
        }
        return this.customersService.getPendingCustomerInfo().pipe(catchError(() => of(null)));
      })
    ).subscribe(info => {
      if (info) {
        this.open(info);
      }
    });
  }

  open(info: PendingCustomerInfo) {
    this.info = { ...info };
    this.saved = false;
    this.saving = false;
    this.dialogWrapper.open();
  }

  onOpen(): void { }

  beforeClose(reason: DialogClosingReason): Boolean {
    if (this.saved) {
      return true;
    }
    if (reason == DialogClosingReason.cancel) {
      if (this.auto_open) {
        localStorage.setItem(CustomerInfoDialogComponent.POSTPONED_KEY, '1');
      }
      return true;
    }
    // stays open until the server has the details
    this.submit();
    return false;
  }

  private submit() {
    this.info_form?.form.markAllAsTouched();
    if (this.saving || !this.info_form?.valid || !this.info.name.trim()) {
      return;
    }
    this.saving = true;
    this.customersService.savePendingCustomerInfo(this.info).subscribe({
      next: () => {
        this.saving = false;
        this.saved = true;
        this.toastService.showSuccess(this.translation.t('customers:info_dialog.saved'));
        this.dialogWrapper.onConfirm();
        this.details_saved.emit({ ...this.info });
      },
      error: () => {
        this.saving = false;
        this.toastService.showError(this.translation.t('customers:info_dialog.failed'));
      }
    });
  }
}
