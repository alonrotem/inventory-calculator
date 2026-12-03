import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { lastValueFrom, Observable, of } from 'rxjs';
import { ListParams, Wing, ShortWingsInfo, WingsList, WingsListItem, WingBaby,  } from '../../types';
import { environment } from '../../environments/environment';
import { UsersService } from './users.service';

@Injectable({
  providedIn: 'root'
})
export class WingsService {

  allWingsAndBabiesCache: ShortWingsInfo[] = [];

  constructor(private apiService: ApiService, private usersService: UsersService) { }

  /**
   * A user without access to wings (by design, e.g. employees) is not asked for lists of wings: the server refuses,
   * and a refusal takes the whole page to "forbidden". Some pages hold components that load them even while hidden.
   */
  private get has_no_wings_access(): boolean {
    return !!this.usersService.currentUserValue && !this.usersService.can('R', 'wings', 'wings_through_orders');
  }

  private no_wings(): Observable<WingsList> {
    return of({ data: [], meta: { page: 1, total_records: 0, total_pages: 1 } } as unknown as WingsList);
  }

  getWing = (id: number): Observable<Wing> => {
    return this.apiService.get(`${environment.serverUrl}/wings/${id}`, {
      responseType: 'json'
    });
  };

  getWingByName = (name: string): Observable<Wing> => {
    return this.apiService.get(`${environment.serverUrl}/wings/names/${name}`, {
      responseType: 'json'
    });
  };

  getWings = (params: ListParams): Observable<WingsList> => {
    if (this.has_no_wings_access) {
      return this.no_wings();
    }
    return this.apiService.get(`${environment.serverUrl}/wings/`, {
      params,
      responseType: 'json'
    });
  };

  /** The list of wings, only the ones assigned to some customer when `assignedOnly`. */
  getWingsFiltered = (params: ListParams, assignedOnly: boolean): Observable<WingsList> => {
    if (this.has_no_wings_access) {
      return this.no_wings();
    }
    return this.apiService.get(`${environment.serverUrl}/wings/`, {
      params: { ...params, assigned_only: assignedOnly ? true : undefined },
      responseType: 'json'
    });
  };

  // sorting and filtering (see ListParams) can be asked for here too; the customer's wings are all returned, not paged
  getWings_for_customer = (customerID: number, customerWingsOnly: boolean=false, list: Partial<ListParams> = {}): Observable<WingsList> => {
    if (this.has_no_wings_access) {
      return this.no_wings();
    }
    return this.apiService.get(`${environment.serverUrl}/wings/customer/${customerID}`, {
      params: { customerWingsOnly, sort_column: list.sort_column, sort_direction: list.sort_direction, filter_column: list.filter_column, filter_expression: list.filter_expression },
      responseType: 'json'
    });
  };
/*
  getWingPositions = (): Observable<WingPosition[]> => {
    return this.apiService.get(`${environment.serverUrl}/wings/positions`, {
      responseType: 'json'
    });
  };
*/  getWingsNames = (): Observable<string[]> => {
      return this.apiService.get(`${environment.serverUrl}/wings/names`, {
        responseType: 'json'
      });
    };
/*
  saveNewWing = (wing: Wing): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/wings/`, wing, { });
  };
*/
  saveWing = (wing: Wing): Observable<any> => {
    this.invalidateWingsCache();
    return this.apiService.put(`${environment.serverUrl}/wings/`, wing, { });
  };

  deleteWing = (id: number): Observable<any> => {
    this.invalidateWingsCache();
    return this.apiService.delete(`${environment.serverUrl}/wings/${id}`, { });
  };

   getAllNonCustomerWingsAndBabies = (wing_id_filter: number=0): Observable<ShortWingsInfo[]> => {
    if (this.has_no_wings_access) {
      return of([]);
    }
    return this.apiService.get(`${environment.serverUrl}/wings/allwingsandbabies/${wing_id_filter}`, { responseType: 'json' }) as Observable<ShortWingsInfo[]>;
    /*
    let wing_data: ShortWingsInfo[] = [];
    if(this.allWingsAndBabiesCache.length == 0) {
      let request_observable = this.apiService.get(`${environment.serverUrl}/wings/allwingsandbabies/0`, { responseType: 'json' }) as Observable<ShortWingsInfo[]>;
      request_observable.subscribe(
      {
        next: (data: ShortWingsInfo[]) => {
          this.allWingsAndBabiesCache = data;
          if(wing_id_filter) {
            wing_data = this.allWingsAndBabiesCache.filter(w => w.w_id == wing_id_filter);
          }
          else {
            wing_data = data;
          }
          return of(wing_data);
        },
        error: (error) => {
          console.log(error);
        }
      });
      //return request_observable;
    }
    return of(wing_data);
    */
  }

  get_wing_ids_assigned_to_customer = (customer_id: number): Observable<number[]> => {
    return this.apiService.get(`${environment.serverUrl}/wings/customer/${customer_id}/wing_ids`, { responseType: 'json' }) as Observable<number[]>;
  }

  sort_babies(items: WingBaby[], reversed: boolean = false): WingBaby[] {
    // ✅ Create a copy first - this prevents mutation of the original array
    return [...items].sort((a, b) => {
        const parsePosition = (pos: string): { prefix: string; number: number } => {
            if (pos.toUpperCase() === 'TOP') {
                return { prefix: 'TOP', number: 0 };
            }

            const match = pos.match(/^([CLR])(\d+)$/i);
            if (!match) {
                throw new Error(`Invalid position format: ${pos}`);
            }

            return {
                prefix: match[1].toUpperCase(),
                number: parseInt(match[2], 10)
            };
        };

        const prefixOrder = ['TOP', 'C', 'L', 'R'];

        const aParsed = parsePosition(a.position);
        const bParsed = parsePosition(b.position);

        const aPrefixIndex = prefixOrder.indexOf(aParsed.prefix);
        const bPrefixIndex = prefixOrder.indexOf(bParsed.prefix);

        if (aPrefixIndex !== bPrefixIndex) {
            return aPrefixIndex - bPrefixIndex;
        }

        return (reversed) ? (bParsed.number - aParsed.number) : (aParsed.number - bParsed.number);
    });
  }

  invalidateWingsCache() {
    this.allWingsAndBabiesCache = [];
  }
}
