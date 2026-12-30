import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { CuttingReportRow, Employee, WorkLocation, WorkQuota } from '../../types';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AllocationReportsService {
  constructor(private apiService: ApiService) { }

  /** The employees the baby cutting reports are made for (the names the report offers). */
  getEmployees = (): Observable<Employee[]> => {
    return this.apiService.get(`${environment.serverUrl}/allocation_reports/employees`, { responseType: 'json' });
  };

  /** The places quotas are sent to for work. */
  getLocations = (): Observable<WorkLocation[]> => {
    return this.apiService.get(`${environment.serverUrl}/allocation_reports/locations`, { responseType: 'json' });
  };

  /** The quotas of an allocation that were sent for work, the latest first. */
  getQuotas = (allocation_id: number): Observable<WorkQuota[]> => {
    return this.apiService.get(`${environment.serverUrl}/allocation_reports/quotas/allocation/${allocation_id}`, { responseType: 'json' });
  };

  /** Records a quota sent for work (an existing location by id, or a new one by name). */
  addQuota = (quota: { allocation_id: number, location_id: number, location_name: string, tails_sent: number, sent_date: string }): Observable<{ id: number, location_id: number }> => {
    return this.apiService.post(`${environment.serverUrl}/allocation_reports/quota`, quota, { responseType: 'json' });
  };

  /** The baby cutting reports of an allocation, the latest end date first. */
  getReports = (allocation_id: number): Observable<CuttingReportRow[]> => {
    return this.apiService.get(`${environment.serverUrl}/allocation_reports/allocation/${allocation_id}`, { responseType: 'json' });
  };
}
