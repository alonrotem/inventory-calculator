import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { Customers, Customer, ListParams, PendingCustomerInfo } from '../../types';
import { environment } from '../../environments/environment';
import { UsersService } from './users.service';

@Injectable({
  providedIn: 'root'
})
export class CustomersService {

  constructor(private apiService: ApiService, private usersService: UsersService) { }

  getCustomer = (id: number): Observable<Customer> => {
    return this.apiService.get(`${environment.serverUrl}/customers/single/${id}`, {
      responseType: 'json'
    });
  };

  getDemoCustomerByUserId = (id: number): Observable<Customer> => {
    return this.apiService.get(`${environment.serverUrl}/customers/demo/${id}`, {
      responseType: 'json'
    });
  };

  /** The customer whose details the logged in user is asked to fill in, or null. */
  getPendingCustomerInfo = (): Observable<PendingCustomerInfo | null> => {
    return this.apiService.get(`${environment.serverUrl}/customers/pending_info`, {
      responseType: 'json'
    });
  };

  savePendingCustomerInfo = (info: PendingCustomerInfo): Observable<{ message: string }> => {
    return this.apiService.put(`${environment.serverUrl}/customers/pending_info/${info.id}`, info, {
      responseType: 'json'
    });
  };

  getCustomers = (params: ListParams): Observable<Customers> => {
    return this.apiService.get(`${environment.serverUrl}/customers/`, {
      params,
      responseType: 'json'
    });
  };

  getCustomerNames = (): Observable<string[]> => {
    return this.apiService.get(`${environment.serverUrl}/customers/names/`, {
      responseType: 'json'
    });
  };

  /*
  saveNewCustomer = (customer: Customer): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/customers/`, customer, { });
  };
  */

  saveCustomer = (customer: Customer): Observable<any> => {
    // a user who manages babies but not customers saves only the babies (the server accepts nothing else from them)
    if (customer.id > 0 && this.usersService.is_babies_only_user()) {
      return this.apiService.put(`${environment.serverUrl}/customers/${customer.id}/babies`, customer, { });
    }
    return this.apiService.put(`${environment.serverUrl}/customers/`, customer, { });
  };

  /** Cleans up the data of a customer (see clean_up in the server): orders, allocations and/or banks. */
  cleanUpCustomer = (id: number, options: { orders: boolean, allocations: boolean, banks: boolean }): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/customers/${id}/clean_up`, options, { });
  };

  deleteCustomer = (id: number): Observable<any> => {
    return this.apiService.delete(`${environment.serverUrl}/customers/${id}`, { });
  };
}
