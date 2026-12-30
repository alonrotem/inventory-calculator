import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { BehaviorSubject, catchError, firstValueFrom, from, InteropObservable, map, Observable, of, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AccountInviteDetails, AccountInviteList, AccountInviteListItem, AccountRequestDetails, AccountRequestInfo, AccountRequestListItem, AccountsRequestList, BasicUserInfoStatus, DisabledCustomerMessage, GeoCoordinates, LoginInfo, LoginLogRecord, nameIdPair, ListParams, RefreshResponse, SignInData, SignInResponse, UpdateProfile, UserDetails, UserListItem, UserProfile, UsersList } from '../../types';
import { RuntimeService } from './runtime.service';

export interface AreaPermission {
  area: string;
  permission: string;
}

@Injectable({
  providedIn: 'root'
})
export class UsersService {

  // 1. Set the initial value to null
  private userSubject = new BehaviorSubject<BasicUserInfoStatus | null>(null);
  
  // 2. Expose as an Observable of User or null
  user$ = this.userSubject.asObservable();

  // 3. Convenience getter for the current value (synchronous)
  get currentUserValue(): BasicUserInfoStatus | null {
    const userstr = localStorage.getItem("User");
    if(userstr){
      const user: BasicUserInfoStatus = JSON.parse(userstr);
      return user;//this.userSubject.value;
    }
    return null;
  }

  setUser(user: BasicUserInfoStatus | null) {
    localStorage.setItem("User", JSON.stringify(user));
    this.userSubject.next(user);
  }

  unsetUser(){
    localStorage.removeItem("User");
    this.userSubject.next(null);
  }

constructor(private apiService: ApiService, private runtimeService: RuntimeService, private router: Router) {
  const savedUser = localStorage.getItem("User");
  if (savedUser) {
    try {
      const parsed: BasicUserInfoStatus = JSON.parse(savedUser);
      // setUser() stores flat — no .info wrapper, just use parsed directly
      this.userSubject.next(parsed); 
    } catch (e) {
      localStorage.removeItem("User");
    }
  }
}
  
  setAccessToken(token: string): void {
    localStorage.setItem("access_token", token.toString());
  }

  getAccessToken(): string | null {
    return localStorage.getItem("access_token");
  }

  getUsers = (params: ListParams): Observable<UsersList> => {
    return this.apiService.get(`${environment.serverUrl}/users/`, {
      params,
      responseType: 'json',
      withCredentials: true
    });
  };

  /** Marks the logged in user as online; sent every minute while the app is open. */
  heartbeat(): Observable<boolean> {
    return this.apiService.post(`${environment.serverUrl}/users/heartbeat`, {}, {
      responseType: 'json',
      withCredentials: true
    });
  }

  getUser = (id: number): Observable<UserDetails> => {
    return this.apiService.get(`${environment.serverUrl}/users/details/${id}`, {       
      responseType: 'json',
      withCredentials: true
    });
  };

  save = (user: UserDetails, profilePicture: Blob | null): Observable<any> => {
    const formData = this.collect_form_data(user, profilePicture);
    return this.apiService.post(`${environment.serverUrl}/users/`, formData, { 
      responseType: 'json',
      withCredentials: true
    });
  };

  delete = (user_id: number): Observable<any> => {
    return this.apiService.delete(`${environment.serverUrl}/users/${user_id}`, { 
      responseType: 'json',
      withCredentials: true
    });
  };

  signupNewUser (signupData: { firstname: string, lastname: string, username: string, password: string, email: string , role: string, is_demo_customer: boolean }): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/signup`, signupData, { });
  }

  sendUserAccountVerificationCode = (email_address: string): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/users/send-user-account-verification-code`, { email_address }, { });
  }

  verifyUserSignUpCode = (code: string): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/users/verify-user-account-code`, { code }, { });
  }

  changePassword = (code: string, password: string, sign_out_from_all: boolean = true): Observable<any> => {
    const cpr = this.apiService.post(`${environment.serverUrl}/users/reset-password`, { code, password, sign_out_from_all }, { });
    return cpr.pipe(
      map((response: any) => {
        if(sign_out_from_all){
          this.purge();
        }
        return response;
      })
    )    
  }

  userForgotPassword = (email_address: string): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/users/forgot-password`, { email_address }, { });
  }

  sendChangedEmailConfirmationCode(email_address: string): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/send-changed-email-verification-code`, { email_address }, { });
  }

  verifyNewEmailCode(email_verification_code: string, cancel_new_address: boolean): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/verify-new-email-code`, { email_verification_code, cancel_new_address }, { });
  }

  /*
  signIn (signinData: SignInData): Observable<BasicUserInfoStatus> {
    const obs = this.apiService.post<SignInResponse>(`${environment.serverUrl}/users/signin`, signinData, { withCredentials: true });
    return obs.pipe(
      map((response: SignInResponse) => {
        console.log("signin response");
        console.dir(response);
        this.setAccessToken(response.access_token);
        this.setUser(response.userInfo);
        return response.userInfo;
      })
    )
  }
  */
  /** The messages about disabled customers that came with the last sign in (the sign in page shows them before going on). */
  signInMessages: DisabledCustomerMessage[] = [];

  signIn(signinData: SignInData): Observable<BasicUserInfoStatus> {
    return from((async () => {
      // Get location data first
      let locationData = null;
      
      try {
            const coords = await this.runtimeService.getCurrentPosition({ 
              enableHighAccuracy: false, 
              maximumAge: 60000,
              timeout: 10000  // Increased from 3000 to 10000 ms
            });
            //coords = { latitude: 42.680400235535714, longitude: 23.311328531456066, accuracy: 0 };
        
        
        if (coords) {
          signinData.origin_geolocation = `${coords.latitude},${coords.longitude}`;

          const address = await this.runtimeService.getReverseGeocode(
            coords.latitude, 
            coords.longitude
          );
          
          signinData.origin_city = address.address.city;
          signinData.origin_country = (address.address.state)? `${address.address.state}, `: '';
          signinData.origin_country += address.address.country;
        }
      } 
      catch (error) {
        console.warn('Failed to get location:', error);
      }

      signinData.origin_browser = this.runtimeService.getBrowserName();
      signinData.origin_os = this.runtimeService.getOS();
      
      const response = await firstValueFrom(
        this.apiService.post<SignInResponse>(
          `${environment.serverUrl}/users/signin`, 
          signinData, 
          { withCredentials: true }
        )
      );
      
      console.log("signin response");
      console.dir(response);
      this.signInMessages = response.disabled_customer_messages ?? [];
      this.setAccessToken(response.access_token);
      this.setUser(response.userInfo);
      
      return response.userInfo;
    })());
  }

  sendInvitationForNewAccount(invitation: AccountInviteDetails): Observable<any>{
    return this.apiService.post(`${environment.serverUrl}/users/invite_user`, invitation, { responseType: 'json' });
  }

  getInvitations(params: ListParams): Observable<AccountInviteList> {
    return this.apiService.get(`${environment.serverUrl}/users/invitations`, { responseType: 'json', params, withCredentials: true });
  }

  getInvitationDetails(id: number): Observable<AccountInviteDetails> {
    return this.apiService.get(`${environment.serverUrl}/users/invitation/${id}`, { responseType: 'json', withCredentials: true });
  }

  resendInvitation(id: number): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/invitation/${id}/resend`, {}, { responseType: 'json', withCredentials: true });
  }

  deleteInvitation(id: number): Observable<any> {
    return this.apiService.delete(`${environment.serverUrl}/users/invitation/${id}`, { responseType: 'json', withCredentials: true });
  }

  cancelInvitation(id: number): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/invitation/${id}/cancel`, {}, { responseType: 'json', withCredentials: true });
  }

  updateInvitation(invitation: AccountInviteDetails): Observable<any> {
    return this.apiService.post(`${environment.serverUrl}/users/invitation/update`, invitation, { responseType: 'json', withCredentials: true });
  }

  sendRequestForNewAccount(account_request: AccountRequestInfo): Observable<any>{
    return this.apiService.post(`${environment.serverUrl}/users/request_account`, account_request, { responseType: 'json', withCredentials: true });
  }

  getAccountRequests(params: ListParams): Observable<AccountsRequestList>{
    return this.apiService.get(`${environment.serverUrl}/users/account_requets`, { responseType: 'json', params, withCredentials: true });
  }

  getAccountRequestDetails = (id: number): Observable<AccountRequestDetails> => {
    return this.apiService.get(`${environment.serverUrl}/users/account_requet/${id}`, {
      responseType: 'json',
      withCredentials: true
    });
  };

  deleteAccountRequest = (id: number): Observable<boolean> => {
    return this.apiService.delete(`${environment.serverUrl}/users/account_requet/${id}`, {
      responseType: 'json',
      withCredentials: true
    });
  }

  approveAccountRequest(request: AccountRequestDetails): Observable<AccountRequestDetails>{
    return this.apiService.post(`${environment.serverUrl}/users/account_requet/approve`, request, {
      responseType: 'json',
      withCredentials: true
    });
  }

  declineAccountRequest(request_id: number, notify_requester: boolean, message_to_requester: string): Observable<boolean>{
    return this.apiService.post(`${environment.serverUrl}/users/account_requet/decline`, { request_id, notify_requester, message_to_requester }, {
      responseType: 'json',
      withCredentials: true
     });
  }

  getRoles():Observable<nameIdPair[]> {
    return this.apiService.get(`${environment.serverUrl}/users/roles/`, { responseType: 'json' });
  }

  checkSignInStatus(): Observable<BasicUserInfoStatus> {
    const emptyUser: BasicUserInfoStatus = {
      id: 0,
      firstname: "",
      lastname: "",
      username: "",
      email: "",
      roles: [],
      photo_url: '',
      customers: [],
      area_permissions: [],
      is_demo_customer: false,
      demo_customer_id: 0
    };
    return this.apiService.get<BasicUserInfoStatus>(
      `${environment.serverUrl}/users/status`, 
      { withCredentials: true }
    ).pipe(
      // 1. Use tap for side effects (updating state)
      tap({
        next: (info) => {
          //console.dir(info);
          //console.log('Session active:', info.username);
          //this.setUser(info);
          //this.userSubject.next(info); // Update your BehaviorSubject
          //sessionStorage.setItem("User", JSON.stringify({ info }));
          this.setUser(info);
        },
        error: (error: HttpErrorResponse) => {
          console.log("SESSION ERROR ");
          console.dir(error);
          if (error.status === 401 || error.status === 403) {
            console.warn(`Session invalid (${error.status}). Clearing state.`);
            //this.setUser(null); // Set userSubject to null
            //sessionStorage.removeItem("User");
            this.unsetUser();
          }
        }
      }),

      // 2. catchError handles the stream so the app doesn't crash
      catchError((error) => {
        console.error("Service caught error:", error);
        //this.setUser(null);
        this.unsetUser();
        return of(emptyUser); // 🎯 This MUST be returned to trigger the Guard's 'else' block
      })
    );
  }

  refreshAccessToken(): Observable<string | null> {
    return this.apiService.get<RefreshResponse>(`${environment.serverUrl}/users/refresh`, { withCredentials: true }).pipe(
      tap({
        next: (res: RefreshResponse) => {
          //console.log("refresh token response");
          //console.dir(res);

          this.setAccessToken(res.access_token);
        }
      }),
      map((res: RefreshResponse) => res.access_token),

      catchError(err => {
        // This means the Refresh Token was invalid/expired/missing (401 or 403 response)
        this.logout();
        return of(null); // Stop the flow by emitting a null value
      })
    );
  }

  /**
   * PURGE: Local cleanup only.
   * Used by the Interceptor when a token refresh fails.
   */
  purge(): void {
    this.setAccessToken("");
    //this.setUser(null);
    this.unsetUser();
    //sessionStorage.removeItem("User");
  }

  /**
   * LOGOUT: API call + Local Cleanup.
   * Returns an Observable as requested.
   */
  logout(): Observable<{ message: string }> {
    return this.apiService.get<{ message: string }>(
      `${environment.serverUrl}/users/logout`, 
      { withCredentials: true }
    ).pipe(
      tap({
        next: (response) => {
          console.log('Server logout successful:', response.message);
          this.purge(); // 🎯 Always purge on success
        },
        error: (err) => {
          console.error('Server logout failed, purging locally anyway', err);
          this.purge(); // 🎯 Purge even if server fails (e.g., cookie already gone)
        }
      })
    );
  }

  /** The sign-ins and logouts of a user (for those who manage users) */
  get_login_log(user_id: number): Observable<LoginLogRecord[]>{
    return this.apiService.get(`${environment.serverUrl}/users/login_log/${user_id}`, {
      responseType: 'json',
      withCredentials: true
    });
  }

  get_logins(user_id:number = 0): Observable<LoginInfo[]>{
    return this.apiService.get(`${environment.serverUrl}/users/get_logins/${user_id}`, {
      responseType: 'json',
      withCredentials: true
    });
  }

  clear_logins(ids: number[]): Observable<LoginInfo[]>{
    return this.apiService.post(`${environment.serverUrl}/users/clear_logins`, { ids }, {
      responseType: 'json',
      withCredentials: true
    });
  }

  get_admins_count(): Observable<number> {
    return this.apiService.get<any>(`${environment.serverUrl}/users/admins_count`, { }).pipe(
      map((response: { admins: number}) => {
        return response.admins; 
      })
    );
  }

  getProfile (): Observable<UserProfile> {
    return this.apiService.get(`${environment.serverUrl}/users/profile/`, {
      responseType: 'json',
      withCredentials: true
    });
  }

  getProfile_by_code (profile_code: string = ""): Observable<UserProfile> {
    return this.apiService.get(`${environment.serverUrl}/users/profile_by_code/${profile_code}`, {
      responseType: 'json'
    });
  }
  
  saveProfile_by_code(profileUpdateInfo: UpdateProfile, profilePicture: Blob | null, profile_code: string): Observable<UserProfile> {
    const formData = this.collect_form_data(profileUpdateInfo, profilePicture);
    formData.append("profile_code", profile_code);
    return this.apiService.post(`${environment.serverUrl}/users/profile_by_code/`, formData, { responseType: 'json' });
  }

  saveProfile(profileUpdateInfo: UpdateProfile, profilePicture: Blob | null): Observable<UserProfile> {
    const formData = this.collect_form_data(profileUpdateInfo, profilePicture);
    return this.apiService.post(`${environment.serverUrl}/users/profile`, formData, { withCredentials: true });
  }
  
  collect_form_data(profileUpdateInfo: any, profilePicture: Blob | null): FormData {
    const formData = new FormData();
    
    // Automatically append all properties from data object
    Object.keys(profileUpdateInfo).forEach(key => {
      const value = profileUpdateInfo[key as keyof UpdateProfile];
      
      if (value !== undefined && value !== null) {
        // Handle arrays (like tags)
        if (Array.isArray(value)) {
          formData.append(key, JSON.stringify(value));
        } 
        // Handle objects
        else if (typeof value === 'object') {
          formData.append(key, JSON.stringify(value));
        }
        // Handle primitives (string, number, boolean)
        else {
          formData.append(key, String(value));
        }
      }
    });
    if(profilePicture){
      //console.log('Appending picture');
      //console.dir(profilePicture);
      formData.append('photo', profilePicture, 'profile.png');
    }
    return formData;
  }

  does_user_have_access_to_area(user: BasicUserInfoStatus | null, required_permissions: AreaPermission[]): boolean {
    if (!user?.area_permissions) return false;
    
    let allowed: boolean = false;
    if(required_permissions) {
      required_permissions.forEach(p => {
        const areaPermission = user.area_permissions.find(ap => ap.area === p.area);
        if(areaPermission && areaPermission.permissions && areaPermission?.permissions.includes(p.permission)){
          allowed = true;
        }
      });
    }
    //not restricted
    else {
      allowed = true;
    }
    return allowed;
  }

  /** May the current user use the hat calculator (calculate and order hats)? C or R on customer_calculate_order. */
  get can_calculate_order(): boolean {
    return this.can('C', 'customer_calculate_order') || this.can('R', 'customer_calculate_order');
  }

  /** Does the current user have the permission (R, C, U or D) in any of the areas? e.g. can('U', 'wings', 'wings_through_orders') */
  can(permission: string, ...areas: string[]): boolean {
    return this.does_user_have_access_to_area(this.currentUserValue, areas.map(area => ({ area, permission })));
  }

  /**
   * A user who may change the babies of the customers' allocations (bank_baby_management) but not the customers themselves:
   * they see the customer page with the details read-only, and save through a narrower endpoint (only the babies).
   */
  is_babies_only_user(user: BasicUserInfoStatus | null = this.currentUserValue): boolean {
    return this.does_user_have_access_to_area(user, [{ area: 'bank_baby_management', permission: 'U' }])
      && !this.does_user_have_access_to_area(user, [{ area: 'customers', permission: 'U' }, { area: 'customer_resources_by_customer_id', permission: 'U' }]);
  }
}
