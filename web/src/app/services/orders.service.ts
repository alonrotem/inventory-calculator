import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { CustomerHat, Order, OrderDetails, OrderListItem, OrdersList, ListParams, OrderStatusHistoryRecord, OrderMaterialSource, OrderUpdate, AllocationOptionBank, PickSegments, TailsOptions } from '../../types';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class OrdersService {

  constructor(private apiService: ApiService) { }

  createOrder = (customerHat: CustomerHat): Observable<any> => {
    return this.apiService.put(`${environment.serverUrl}/orders/`, customerHat, { });
  };

  updateOrder(order_id: number, changes: OrderUpdate): Observable<{ message: string, order_status: string }> {
    return this.apiService.put(`${environment.serverUrl}/orders/${order_id}`, changes, { });
  }

  getOrders = (params: ListParams, customer_id: number): Observable<OrdersList> => {
    if(customer_id > 0)
      params["customer_id"] = customer_id;
    
    return this.apiService.get(`${environment.serverUrl}/orders/`, {
      params,
      responseType: 'json'
    });
  };

  getOrder = (order_id: number): Observable<OrderDetails> => {
    return this.apiService.get(`${environment.serverUrl}/orders/${order_id}`, {
      responseType: 'json'
    });
  };

  getAllocationOptions(order_id: number, segments: PickSegments): Observable<{ banks: AllocationOptionBank[] }> {
    return this.apiService.get(`${environment.serverUrl}/orders/${order_id}/allocation_options`, {
      params: { segments },
      responseType: 'json'
    });
  }

  pickAllocation(order_id: number, segments: PickSegments, allocation_id: number): Observable<{ message: string, order_status: string }> {
    return this.apiService.post(`${environment.serverUrl}/orders/${order_id}/allocation`, { segments, allocation_id }, { });
  }

  getTailsOptions(order_id: number): Observable<TailsOptions> {
    return this.apiService.get(`${environment.serverUrl}/orders/${order_id}/tails_options`, {
      responseType: 'json'
    });
  }

  /** picks: the tails allocation of each side which has an overdraft (the same one for both when the user chose so) */
  pickTails(order_id: number, picks: { l?: number, r?: number }): Observable<{ message: string, order_status: string }> {
    return this.apiService.post(`${environment.serverUrl}/orders/${order_id}/tails`, picks, { });
  }

  getOrderStatusHistory(order_id: number): Observable<OrderStatusHistoryRecord[]> {
    return this.apiService.get(`${environment.serverUrl}/orders/${order_id}/status_history`, {
      responseType: 'json'
    });
  }

  getOrderMaterialSources(order_id: number): Observable<OrderMaterialSource[]> {
    return this.apiService.get(`${environment.serverUrl}/orders/${order_id}/material_sources`, {
      responseType: 'json'
    });
  }

  changeOrderStatus(order_id: number, order_status: string, notes: string): Observable<{ order_status: string, date: string }> {
    return this.apiService.post(`${environment.serverUrl}/orders/status/`, { order_id, order_status, notes }, { });
  }

  updateOrderProperty(order_id: number, property: string, value: string):Observable<any> {
    console.log("updateOrderProperty(order_id: "+order_id+", property: "+property+", value: "+value+")" );
    return this.apiService.post(`${environment.serverUrl}/orders/property/`, { order_id, property, value }, { });
  }
}
