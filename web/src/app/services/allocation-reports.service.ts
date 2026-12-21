import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { CuttingReportRow, Employee } from '../../types';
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

  /** The baby cutting reports of an allocation, the latest end date first. */
  getReports = (allocation_id: number): Observable<CuttingReportRow[]> => {
    return this.apiService.get(`${environment.serverUrl}/allocation_reports/allocation/${allocation_id}`, { responseType: 'json' });
  };
}
