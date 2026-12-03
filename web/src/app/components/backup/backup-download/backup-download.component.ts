import { Component } from '@angular/core';
import { SavedBackupsDialogComponent } from '../saved-backups-dialog/saved-backups-dialog.component';
import { saveAs } from 'file-saver';
import { BackupService } from '../../../services/backup.service';
import { faCloudDownload, faServer, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { ToastService } from '../../../services/toast.service';

@Component({
  selector: 'app-backup-download',
  standalone: true,
  imports: [TranslatePipe,  FaIconComponent, FormsModule, SavedBackupsDialogComponent ],
  templateUrl: './backup-download.component.html',
  styleUrl: './backup-download.component.scss'
})
export class BackupDownloadComponent {
  faCloudDownload: IconDefinition = faCloudDownload;
  downloadZip: boolean = true;
  deleteExistingRecords: boolean = false;
  // what to do with the backup: download it, keep it on the server (the last 20), or both
  downloadBackup: boolean = true;
  saveOnServer: boolean = false;

  faServer: IconDefinition = faServer;

  constructor(private backupService: BackupService, private toastService: ToastService, private translation: TranslationService){

  }

  get_backup() {
    if (!this.downloadBackup && !this.saveOnServer) {
      return;
    }
    this.backupService.getBackup(this.downloadZip, !this.deleteExistingRecords, this.downloadBackup, this.saveOnServer).subscribe({ next: async (response) => {
      if (this.downloadBackup) {
        const contentDisposition = response.headers.get('Content-Disposition');
        const filename = this.backupService.extractFilename(contentDisposition) || 'backup_file';

        // Create a link element and trigger the download
        const blob = new Blob([response.body!], { type: response.body!.type });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.URL.revokeObjectURL(url); // Clean up URL
      }
      if (this.saveOnServer) {
        // the name of the saved file: in the body when it is not downloaded, otherwise the name of the download
        let saved_name = '';
        try {
          saved_name = this.downloadBackup
            ? (this.backupService.extractFilename(response.headers.get('Content-Disposition')) || '')
            : (JSON.parse(await response.body!.text()).filename || '');
        } catch { }
        this.toastService.showSuccess(this.translation.t('backup:saved_on_server', { filename: saved_name }));
      }
    },
    error: (err) => {
      console.dir(err.message ?? err.error?.message);
      this.toastService.showError(err?.message || this.translation.t('backup:create_failed'));
    }
  })
  };
}
