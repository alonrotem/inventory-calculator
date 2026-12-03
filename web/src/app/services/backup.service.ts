import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { HttpResponse } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class BackupService {

  constructor(private apiService: ApiService) { }

  // download: the zip is sent back; save_on_server: the server also keeps it (the last 20). When it is not downloaded, the body is a small json with the saved file name.
  getBackup = (zipped: boolean, keep_existing_records: boolean, download: boolean = true, save_on_server: boolean = false): Observable<HttpResponse<Blob>> => {
    const baclup_fetch_url = "/backup/" + (zipped? "zip/": "");
    return this.apiService.get_file(`${environment.serverUrl}${baclup_fetch_url}?keep_existing_records=${keep_existing_records}&download=${download}&save_on_server=${save_on_server}`);
  };

  // the backups saved on the server, the newest first
  getSavedBackups = (): Observable<{ filename: string, date: string }[]> => {
    return this.apiService.get<{ filename: string, date: string }[]>(`${environment.serverUrl}/backup/saved`, { });
  }

  downloadSavedBackup = (filename: string): Observable<HttpResponse<Blob>> => {
    return this.apiService.get_file(`${environment.serverUrl}/backup/saved/${encodeURIComponent(filename)}`);
  }

  deleteSavedBackup = (filename: string): Observable<any> => {
    return this.apiService.delete(`${environment.serverUrl}/backup/saved/${encodeURIComponent(filename)}`, { });
  }

  restoreSavedBackup = (filename: string, conf_del_all: boolean): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/backup/restore_saved`, { filename, conf_del_all }, { });
  }

  uploadBackup = (formData: FormData): Observable<any> => {
    return this.apiService.post(`${environment.serverUrl}/backup/`, formData, { });
  }

  extractFilename(contentDisposition: string | null): string | null {
    if (!contentDisposition) return null;
    
    const filenameRegex = /filename="?([^"]+)"?/;
    const match = contentDisposition.match(filenameRegex);
    return match ? match[1] : null;
  }
}
