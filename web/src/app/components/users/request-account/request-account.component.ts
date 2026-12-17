import { Component, ViewChild } from '@angular/core';
import { AccountRequestInfo } from '../../../../types';
import { FormsModule, NgForm } from '@angular/forms';
import { NgIf } from '@angular/common';
import { TranslatePipe } from '../../../i18n/translate.pipe';

import { AddressFieldsComponent } from '../../common/address-fields/address-fields.component';

@Component({
  selector: 'app-request-account',
  standalone: true,
  imports: [TranslatePipe,  FormsModule, NgIf, AddressFieldsComponent ],
  templateUrl: './request-account.component.html',
  styleUrl: './request-account.component.scss'
})
export class RequestAccountComponent {

  @ViewChild('account_request_form') account_request_form!: NgForm;

  request: AccountRequestInfo = {
    firstname: '',
    lastname: '',
    email: '',
    phone: '',
    details: '',
    address: '',
    business_name: ''
  };

  reset(){
    this.request = {
      firstname: '',
      lastname: '',
      email: '',
      phone: '',
      details: '',
      address: '',
      business_name: ''      
    };
    this.account_request_form.form.markAsUntouched();
    this.account_request_form.form.markAsPristine();
  }

  isValid(){
    this.account_request_form.form.markAllAsTouched();
    return this.account_request_form.form.valid;
  }

  get_data(){
    if(this.isValid()) {
      return this.request;
    }
    throw new Error("Invalid details!");
  }
}
