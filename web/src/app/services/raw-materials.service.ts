import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { ListParams, PurchaseOrder, RawMaterial, RawMaterialBasicDetails, RawMaterials } from '../../types';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class RawMaterialsService {

  constructor(private apiService: ApiService) { }

  getRawMaterial = (id: number): Observable<RawMaterial> => {
    return this.apiService.get(`${environment.serverUrl}/raw_materials/single/${id}`, {
      responseType: 'json'
    });
  };

  // the orders which were made from a purchase
  getOrdersOfPurchase = (purchase_id: number): Observable<PurchaseOrder[]> => {
    return this.apiService.get(`${environment.serverUrl}/raw_materials/purchases/${purchase_id}/orders`, {
      responseType: 'json'
    });
  };

  getRawMaterials = (params: ListParams): Observable<RawMaterials> => {
    return this.apiService.get(`${environment.serverUrl}/raw_materials/`, {
      params,
      responseType: 'json'
    });
  };

  getRawMaterialBasicDetails = (customer_id: number=-1): Observable<RawMaterialBasicDetails[]> => {
    console.log("getRawMaterialBasicDetails...")
    return this.apiService.get(`${environment.serverUrl}/raw_materials/names/${customer_id}`, {
      responseType: 'json'
    });
  };

  getRawMaterialColors = (): Observable<string[]> => {
    return this.apiService.get(`${environment.serverUrl}/raw_materials/colors/`, {
      responseType: 'json'
    });
  };

  getRawMaterialQuantityUnits = (): Observable<string[]> => {
    return this.apiService.get(`${environment.serverUrl}/raw_materials/quantity_units/`, {
      responseType: 'json'
    });
  };
/*
  saveNewRawMaterial = (material: RawMaterial): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/raw_materials/`, material, { });
  };
*/
  //save: update or create
  save = (material: RawMaterial): Observable<any> => {
    return this.apiService.put(`${environment.serverUrl}/raw_materials/`, material, { }); //${material.id}
  };

  deleteRawMaterial = (id: number): Observable<any> => {
    return this.apiService.delete(`${environment.serverUrl}/raw_materials/${id}`, { });
  };
}
