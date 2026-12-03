import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable, of } from 'rxjs';
import { UsersService } from './users.service';
import { Knife, KnivesList, ListParams } from '../../types';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class KnivesService {

  constructor(private apiService: ApiService, private usersService: UsersService) { }

  getKnife = (id: number): Observable<Knife> => {
    return this.apiService.get(`${environment.serverUrl}/knives/single/${id}`, {
      responseType: 'json'
    });
  };

  // with_shape: include each knife's drawing (data), e.g. for thumbnails
  getKnives = (params: ListParams, with_shape: boolean = false): Observable<KnivesList> => {
    // a user without access to knives (by design, e.g. employees) has none: the server is not asked, it would only refuse
    if (this.usersService.currentUserValue && !this.usersService.can('R', 'knives')) {
      return of({ data: [], meta: { page: 1, total_records: 0, total_pages: 1 } } as KnivesList);
    }
    return this.apiService.get(`${environment.serverUrl}/knives/`, {
      params: with_shape ? { ...params, with_shape: true } : params,
      responseType: 'json'
    });
  };

  //save: update or create
  save = (knife: Knife): Observable<any> => {
    return this.apiService.put(`${environment.serverUrl}/knives/`, knife, { });
  };

  deleteKnife = (id: number): Observable<any> => {
    return this.apiService.delete(`${environment.serverUrl}/knives/${id}`, { });
  };
}
