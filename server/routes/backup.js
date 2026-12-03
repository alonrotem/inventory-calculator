const express = require('express');
const router = express.Router();
const backup = require('../services/backup');
const helper = require('../helper');
//const node_zip = require('node-zip');
const JSZip = require("jszip");
const multer = require('multer');
const config = require('../config');
const path = require('path');
const fs = require("fs");
const { logger } =  require('../logger');
const { auth_request } = require('../middleware/auth_request');

// Set up multer for file upload (store in memory or disk)
const storage = multer.memoryStorage(); // Store file in memory buffer
const upload = multer({ storage: storage });

function add_all_files_in_folder_to_zip(zip, local_dir, relative_path_in_zip) {
    const fileList = fs.readdirSync(local_dir);
    fileList.forEach((file) => {
      const filePath = path.join(local_dir, file);
      const pathInZip = path.join(relative_path_in_zip, file)
        .replaceAll(path.sep, path.posix.sep)
        .replace(/^\/+/g, '');
  
      try {
        const fileData = fs.readFileSync(filePath); // Read binary file
        zip.file(pathInZip, fileData); // Add to ZIP
      } 
      catch (err) {
        logger.error(`Error reading ${file}: ${err}`);
      }
    });
}

// Backups saved on the server (a volume of the docker compose: ./server/backups:/server/backups)
const backupsDir = path.join(__dirname, '..', 'backups');
const MAX_SERVER_BACKUPS = 20;

// The start of the backup file names: year-month-day hours_minutes_seconds (24 hours). Example: 2026-12-01 12_13_01
function backup_timestamp(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}_${two(date.getMinutes())}_${two(date.getSeconds())}`;
}

// Keeps the newest MAX_SERVER_BACKUPS backups in the folder (by the time they were saved), deleting the oldest ones.
// Only files that look like backups of this system (...-db-backup.zip) are counted and deleted.
function remove_old_server_backups() {
  const backups = fs.readdirSync(backupsDir)
    .filter((file) => file.endsWith('-db-backup.zip'))
    .map((file) => ({ file, time: fs.statSync(path.join(backupsDir, file)).mtimeMs }))
    .sort((a, b) => (b.time - a.time) || b.file.localeCompare(a.file));    // the newest first
  const removed = [];
  for (const old of backups.slice(MAX_SERVER_BACKUPS)) {
    fs.unlinkSync(path.join(backupsDir, old.file));
    removed.push(old.file);
  }
  return removed;
}

// query: keep_existing_records, filename (optional), download (default true: the zip is sent back),
// save_on_server (default false: the zip is saved in the backups folder of the server, keeping the last MAX_SERVER_BACKUPS)
router.get('/zip', auth_request([{requiredArea: 'backup', requiredPermission:'R'}]) ,async function(req, res, next) {
  try {
    logger.info(`get /backup/zip/filename=${req.query.filename}&keep_existing_records=${req.query.keep_existing_records}&download=${req.query.download}&save_on_server=${req.query.save_on_server}`);
    const download = (req.query.download === undefined) ? true : helper.var_to_bool(req.query.download);
    const save_on_server = helper.var_to_bool(req.query.save_on_server);
    if(!download && !save_on_server) {
      return res.status(400).json({ message: req.t('server:backup.nothing_selected') });
    }
    let host = req.headers.host.split(":")[0];
    let backup_file_name = (req.query.filename)? path.basename(String(req.query.filename)) : backup_timestamp(new Date()) + `-${host}-db-backup.zip`;
    if(!backup_file_name.endsWith(".zip")){
      backup_file_name += ".zip";
    }
    let keep_existing_records = helper.var_to_bool(req.query.keep_existing_records);
    let inserts = await backup.get_backup(keep_existing_records);

    const zip = new JSZip();
    zip.file('backup.sql', inserts);
    zip.file('hostname.txt', host); //check if we are on prod or dev
    add_all_files_in_folder_to_zip(zip, config.hatsUploadDir, config.hats_pictures_path);
    add_all_files_in_folder_to_zip(zip, config.userUploadDir, config.user_pictures_path);

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

    if(save_on_server) {
      fs.mkdirSync(backupsDir, { recursive: true });
      fs.writeFileSync(path.join(backupsDir, backup_file_name), zipBuffer);
      const removed = remove_old_server_backups();
      logger.info(`Backup saved on the server: ${backup_file_name}` + (removed.length > 0 ? `; removed the oldest: ${removed.join(', ')}` : ''));
    }

    if(!download) {
      return res.json({ message: req.t('server:backup.saved_on_server', { filename: backup_file_name }), filename: backup_file_name });
    }

    res.setHeader('Content-disposition', 'attachment; filename=' + backup_file_name);
    res.setHeader('Content-type', 'application/zip');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(zipBuffer);
    res.end();
  } 
  catch (err) {
    logger.error(`Error creating zipped backup ${err.message}`);
    next(err);
  }
});

// Restores a backup zip (the sql of the database, and the pictures). Returns the sql text.
async function restore_zip_buffer(buffer, confirm_delete_records) {
  const zip = await JSZip.loadAsync(buffer); // Load ZIP buffer
  let textFileContent = ""; // To store text file content

  // Extract files
  for (const filename of Object.keys(zip.files)) {
    const file = zip.files[filename];

    if (file.dir) continue; // Skip directories

    // hostname.txt only tells where the backup came from: it must not replace the one of this server
    if (filename === 'hostname.txt') continue;

    if (filename.endsWith(".sql")) {
      textFileContent = await file.async("text");
      if(textFileContent) {
        await backup.restore_backup(textFileContent, confirm_delete_records);
      }
    }
    else {
      const filePath = path.join(__dirname, "..", filename);
      let outputDir = "";
      let pathParts = filename.split(path.posix.sep);
      if(pathParts.length > 1){
        pathParts.splice(pathParts.length-1, 1);
        outputDir = path.join(__dirname, "..", pathParts.join(path.posix.sep));
      }
      if ((outputDir) && !fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
      }
      const fileBuffer = await file.async("nodebuffer");
      fs.writeFileSync(filePath, fileBuffer); // Overwrite if exists
      //console.log(`Extracted binary file: ${filename} -> ${filePath}`);
    }
  }
  return textFileContent;
}

// The backups saved on the server, the newest first: [{ filename, date }]
// date: from the start of the file name (year-month-day hours_minutes_seconds), else the time the file was saved (both as 2026-12-01 12:13:01)
router.get('/saved', auth_request([{requiredArea:'backup', requiredPermission:'R'}]), async function(req, res, next) {
  try {
    logger.info(`get /backup/saved`);
    if(!fs.existsSync(backupsDir)) {
      return res.json([]);
    }
    const saved = fs.readdirSync(backupsDir)
      .filter((file) => file.endsWith('-db-backup.zip'))
      .map((file) => {
        const stamp = file.match(/^(\d{4}-\d{2}-\d{2}) (\d{2})_(\d{2})_(\d{2})/);
        const date = stamp
          ? `${stamp[1]} ${stamp[2]}:${stamp[3]}:${stamp[4]}`
          : helper.dateStr(fs.statSync(path.join(backupsDir, file)).mtime);
        return { filename: file, date };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.filename.localeCompare(a.filename));
    res.json(saved);
  }
  catch (err) {
    logger.error(`Error listing the backups saved on the server: ${err.message}`);
    next(err);
  }
});

// The full path of a backup saved on the server, or null: only a file name of the backups folder is accepted (no paths)
function saved_backup_path(filename) {
  if(!filename || filename !== path.basename(filename) || !filename.endsWith('.zip')) {
    return null;
  }
  const file_path = path.join(backupsDir, filename);
  return fs.existsSync(file_path) ? file_path : null;
}

// Downloads a backup that is saved on the server (the same permission as creating one for download)
router.get('/saved/:filename', auth_request([{requiredArea:'backup', requiredPermission:'R'}]), function(req, res, next) {
  logger.info(`get /backup/saved/${req.params.filename}`);
  const file_path = saved_backup_path(req.params.filename);
  if(!file_path) {
    return res.status(404).json({ message: req.t('server:backup.saved_not_found') });
  }
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.download(file_path, req.params.filename, (err) => {
    if(err) {
      logger.error(`Error sending the saved backup ${req.params.filename}: ${err.message}`);
      if(!res.headersSent) {
        next(err);
      }
    }
  });
});

// Deletes a backup that is saved on the server
router.delete('/saved/:filename', auth_request([{requiredArea:'backup', requiredPermission:'D'}]), function(req, res, next) {
  logger.info(`delete /backup/saved/${req.params.filename}`);
  try {
    const file_path = saved_backup_path(req.params.filename);
    if(!file_path) {
      return res.status(404).json({ message: req.t('server:backup.saved_not_found') });
    }
    fs.unlinkSync(file_path);
    res.json({ message: req.t('server:backup.saved_deleted', { filename: req.params.filename }) });
  }
  catch (err) {
    logger.error(`Error deleting the saved backup ${req.params.filename}: ${err.message}`);
    next(err);
  }
});

// Restores a backup that is saved on the server: { filename, conf_del_all }
router.post('/restore_saved', auth_request([{requiredArea:'backup', requiredPermission:'C'}]), async (req, res) => {
  logger.info(`post /backup/restore_saved filename=${req.body?.filename}`);
  try {
    const filename = String(req.body?.filename ?? '');
    // only a file name of the backups folder (no paths)
    if(!filename || filename !== path.basename(filename) || !filename.endsWith('.zip') || !fs.existsSync(path.join(backupsDir, filename))) {
      return res.status(404).json({ message: req.t('server:backup.saved_not_found') });
    }
    const confirm_delete_records = helper.var_to_bool(req.body?.conf_del_all);
    try {
      const buffer = fs.readFileSync(path.join(backupsDir, filename));
      await restore_zip_buffer(buffer, confirm_delete_records);
      res.json({ message: req.t('server:backup.restored') });
    }
    catch (error) {
      logger.error(`Error restoring the saved backup ${filename}: ${error}`);
      res.status(500).json({ message: req.t('server:backup.restore_failed') });
    }
  }
  catch (error) {
    logger.error(`Error processing the saved backup request: ${error}`);
    res.status(500).json({ message: req.t('server:backup.process_failed') });
  }
});

router.post('/', auth_request([{requiredArea:'backup', requiredPermission:'C'}]), upload.single('file'), async (req, res) => {
  logger.info(`post /backup/`);

  try {
    const parsedData = JSON.parse(req.body.data);
    const confirm_delete_records = parsedData.conf_del_all;  

    if (!req.file) {
      return res.status(400).json({ message: req.t('server:backup.no_file') });
    }
    // Check if the uploaded file is a ZIP file
    const fileType = req.file.mimetype; // Get the MIME type of the uploaded file
    if (fileType !== 'application/zip' && fileType !== 'application/x-zip-compressed') {
      logger.error("No zip backup file sent");
      return res.status(400).json({ message: req.t('server:backup.expecting_zip') });
    }
    //--------------
    try {
      const textFileContent = await restore_zip_buffer(req.file.buffer, confirm_delete_records);

      res.json({
        message: req.t('server:backup.restored'),
        textContent: textFileContent, // Send text content in response if needed
      });
    }
    catch (error) {
      logger.error(`Error restoring backup: ${error}`);
      res.status(500).json({ message: req.t('server:backup.restore_failed') });
    }
  } 
  catch (error) {
    logger.error(`Error processing file: ${error}`);
    res.status(500).json({ message: req.t('server:backup.process_failed') });
  }
});

module.exports = router;