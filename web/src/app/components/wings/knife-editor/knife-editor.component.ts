import { AfterViewInit, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { UsersService } from '../../../services/users.service';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { saveAs } from 'file-saver';
import { faArrowLeft, faEraser, faFilePdf, faFolderOpen, faPrint, faRotateLeft, faSave, faTrashAlt } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { Observable, firstValueFrom, throwError } from 'rxjs';
import { UnsavedNavigationConfirmationService } from '../../../services/unsaved-navigation-confirmation.service';
import { HasUnsavedChanges } from '../../../guards/unsaved-changes-guard';
import { UnsavedChangesDialogComponent } from '../../common/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { SaveChangesButtonComponent } from '../../common/save-changes-button/save-changes-button.component';
import { GlobalsService } from '../../../services/globals.service';
import { KnivesService } from '../../../services/knives.service';
import { ToastService } from '../../../services/toast.service';
import { Knife, nameIdPair } from '../../../../types';
import { ConfirmationDialogComponent } from '../../common/confirmation-dialog/confirmation-dialog.component';
import {
  GUIDE_COLOR, MAX_TOP_WIDTH_CM, pointAlong, cloneNodes, KnifeNode, KnifeRegion, KnifeRegions, REGION_INFO, REGION_KEYS, RegionKey, Vec,
  add, bakeShape, bezierPoint, dist, indexOfId, isStraight, len, lerp, measureSpan, mul, norm,
  outlineSamples, regionLength, regionSegments, sampleRegion, segment, shortestRegion, splitSegment, sub
} from './knife-shape';
import { traceOutline } from './outline-tracer';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { fitOutline } from './bezier-fit';
import { loadImageFile, loadPdfPage } from './image-source';
import { PreviewBaby, buildBabyPreview } from './baby-preview';
import { knifePdf, layoutKnifeSheet, printKnifeSheet } from './knife-print';

type Tool = 'edit' | 'mark' | 'straighten';
type Drag = { kind: 'node' | 'hIn' | 'hOut'; id: number; undoSaved: boolean } | { kind: 'pan'; last: Vec };

const MAX_TRACE_DIM = 2400;   // larger scans are traced on a downscaled copy
const HIT_RADIUS = 8;         // screen px
const MAX_UNDO = 100;
const IMPORT_UNITS_PER_CM = 100;
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-knife-editor',
  standalone: true,
  imports: [NgIf, FormsModule, ConfirmationDialogComponent, FaIconComponent, UnsavedChangesDialogComponent, SaveChangesButtonComponent, TranslatePipe],
  templateUrl: './knife-editor.component.html',
  styleUrl: './knife-editor.component.scss'
})
export class KnifeEditorComponent implements OnInit, AfterViewInit, OnDestroy, HasUnsavedChanges {

  @ViewChild('editor_canvas') editorCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('confirm_action') confirm_action!: ConfirmationDialogComponent;
  @ViewChild('unsaved_changes_dialog') unsaved_changes_dialog!: UnsavedChangesDialogComponent;

  readonly faEraser = faEraser;
  readonly faArrowLeft = faArrowLeft;
  readonly faSave = faSave;
  readonly faFilePdf = faFilePdf;
  readonly faPrint = faPrint;
  readonly faRotateLeft = faRotateLeft;
  readonly faFolderOpen = faFolderOpen;
  readonly faTrashAlt = faTrashAlt;
  readonly regionKeys = REGION_KEYS;
  readonly regionInfo = REGION_INFO;   // the colors; the names are translated, see regionLabel

  private translation = inject(TranslationService);

  name = '';
  knifeId: number | null = null;   // database record being edited; null for a new knife
  private usersService = inject(UsersService);
  /** Saving needs create (a new knife) or update (an existing one), deleting needs delete: the buttons are for users who have them. */
  get can_save(): boolean { return this.usersService.can(this.knifeId ? 'U' : 'C', 'knives'); }
  get can_delete(): boolean { return this.usersService.can('D', 'knives'); }
  private openedWithKnifeId: number | null = null;   // opened from a knife's details page (?id=)

  // database
  showDbList = false;
  loadingList = false;
  savedKnives: nameIdPair[] = [];
  dbSelection: number | null = null;

  // source scan (model units are its pixels)
  source: HTMLCanvasElement | null = null;
  sourceName = '';
  fileDpi: number | null = null;
  pdfPage = 1;
  pdfPageCount = 0;
  private pdfData: ArrayBuffer | null = null;
  private loadedPdfPage = 1;
  showImage = true;
  imageOpacity = 0.5;

  // tracing
  autoThreshold = true;
  threshold = 128;
  usedAlpha = false;
  tolerance = 2;
  cornerAngle = 35;
  private contour: Vec[] | null = null;

  // shape
  nodes: KnifeNode[] = [];
  regions: KnifeRegions = {};
  selectedId: number | null = null;
  showPoints = true;
  private nextId = 1;

  // orientation: mirror (optional), then rotate around the pivot
  rotation = 0;
  flipped = false;
  private pivot: Vec = { x: 0, y: 0 };

  widthCm: number | null = null;
  calculateWingsByCrown = false;     // the number of wings per hat is calculated from the crown width (otherwise: the default / the user's entry)

  // babies preview
  showBabies = false;
  previewLefts = 8;
  previewRights = 8;
  previewCrownSplit = 4;

  // tools
  tool: Tool = 'edit';
  markKey: RegionKey | null = null;
  private markFirstId: number | null = null;
  private straightenFirst: Vec | null = null;

  // view
  private zoom = 1;
  private pan: Vec = { x: 0, y: 0 };
  private cursor: Vec | null = null;
  private drag: Drag | null = null;
  private dpr = 1;
  private ctx!: CanvasRenderingContext2D;
  private resizeObserver!: ResizeObserver;
  private redrawPending = false;
  private viewFitted = false;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private themeSubscription: Subscription;

  color = '';
  backcolor = '';
  status = this.translation.t('knives:editor.status.start');
  busy = false;
  dragOver = false;
  private dirty = false;   // changed since it was loaded, traced or exported
  private initialState: string | null = null;   // the knife as it was imported, for "Revert changes"

  constructor(private globalService: GlobalsService, private ngZone: NgZone,
              private knivesService: KnivesService, private toastService: ToastService,
              private activatedRoute: ActivatedRoute, private router: Router,
              private unsavedNavigationConfirmationService: UnsavedNavigationConfirmationService) {
    this.setColors(this.globalService.currentTheme());
    this.translation.changed.pipe(takeUntilDestroyed()).subscribe(() => this.requestDraw());   // the texts on the canvas
    this.themeSubscription = this.globalService.themeChanged.subscribe({
      next: (theme: string) => {
        this.setColors(theme);
        this.requestDraw();
      }
    });
  }

  /** Leaving with unsaved changes asks to save or discard them. */
  hasUnsavedChanges(): Observable<boolean> | Promise<boolean> | boolean {
    return this.unsavedNavigationConfirmationService.handle({
      hasChanges: () => this.dirty,
      saveFn: () => {
        const knife = this.getKnife();
        // incomplete (the reason is in the status line): stay on the page
        return knife ? this.knivesService.save(knife) : throwError(() => new Error(this.status));
      },
      confirmationDialog: this.unsaved_changes_dialog
    });
  }

  get hasChanges(): boolean {
    return this.dirty;
  }

  /** Back to the knife's details page when the editor was opened from it, otherwise to the knives list. */
  goBack(textInfo: string = '', isError: boolean = false) {
    const state = { info: { textInfo, isError } };
    if (this.openedWithKnifeId && this.knifeId) {
      this.router.navigate(['templates/knives/details'], { queryParams: { id: this.knifeId }, state });
    }
    else {
      this.router.navigate(['templates/knives/list'], { state });
    }
  }

  /** ?id=N opens that knife from the database (Advanced edit on the knife's page). */
  async ngOnInit() {
    const id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));
    if (!id) {
      return;
    }
    this.openedWithKnifeId = id;
    this.busy = true;
    this.status = this.translation.t('knives:editor.status.loading_knife');
    try {
      const knife = await firstValueFrom(this.knivesService.getKnife(id));
      if (!knife?.id) {
        throw new Error(this.translation.t('knives:editor.errors.not_found'));
      }
      this.loadKnife(knife, true);
      this.status = this.translation.t('knives:editor.status.opened', { name: knife.name });
    }
    catch (e) {
      this.status = this.translation.t('knives:editor.status.open_failed', { reason: this.errorMessage(e) });
    }
    finally {
      this.busy = false;
    }
  }

  ngAfterViewInit(): void {
    const canvas = this.editorCanvas.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    this.ngZone.runOutsideAngular(() => {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(canvas.parentElement!);
    });
    this.resizeCanvas();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.themeSubscription.unsubscribe();
  }

  setColors(theme: string) {
    this.color = (theme == 'dark') ? '#f8f9fa' : '#212529';
    this.backcolor = (theme == 'dark') ? '#212529' : '#f8f9fa';
  }

  /** The translated name of a region (the labels in REGION_INFO are English). */
  regionLabel(key: RegionKey): string {
    return this.translation.tx('knives:region_names.' + key);
  }

  /** Clears everything and starts over. */
  async reset() {
    if (this.nodes.length || this.source) {
      const confirmed = await this.confirm_action.open_with_message({
        modalText: this.translation.t('knives:editor.dialogs.reset_text'),
        modalTitle: this.translation.t('knives:editor.dialogs.reset_title'),
        btnYesClass: "btn-danger",
        btnYesText: this.translation.t('knives:editor.dialogs.reset_yes'),
        btnYesIcon: faEraser
      });
      if (!confirmed) {
        return;
      }
    }
    this.clearAll();
  }

  private clearAll() {
    this.name = '';
    this.source = null;
    this.sourceName = '';
    this.fileDpi = null;
    this.pdfData = null;
    this.pdfPage = 1;
    this.pdfPageCount = 0;
    this.autoThreshold = true;
    this.usedAlpha = false;
    this.contour = null;
    this.nodes = [];
    this.regions = {};
    this.selectedId = null;
    this.rotation = 0;
    this.flipped = false;
    this.widthCm = null;
    this.calculateWingsByCrown = false;
    this.showBabies = false;
    this.undoStack = [];
    this.redoStack = [];
    this.cancelTool();
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.viewFitted = false;
    this.dirty = false;
    this.initialState = null;
    this.knifeId = null;
    this.status = this.translation.t('knives:editor.status.start');
    this.requestDraw();
  }

  markDirty() {
    this.dirty = true;
  }

  get canRevert(): boolean {
    return this.dirty && !!this.initialState;
  }

  private snapshotState(): string {
    return JSON.stringify({
      nodes: this.nodes, regions: this.regions, rotation: this.rotation, flipped: this.flipped, widthCm: this.widthCm, calculateWingsByCrown: this.calculateWingsByCrown, name: this.name
    });
  }

  /** A knife was just imported: remember it as the state to revert to. */
  private markImported() {
    // undo goes back to this point and no further (not into a knife that was replaced)
    this.undoStack = [];
    this.redoStack = [];
    this.dirty = false;
    this.initialState = this.snapshotState();
  }

  /** Goes back to the knife as it was imported. */
  async revertChanges() {
    if (!this.canRevert) {
      return;
    }
    const confirmed = await this.confirm_action.open_with_message({
      modalText: this.translation.t('knives:editor.dialogs.revert_text'),
      modalTitle: this.translation.t('knives:editor.dialogs.revert_title'),
      btnYesClass: "btn-danger",
      btnYesText: this.translation.t('knives:editor.dialogs.revert_yes'),
      btnYesIcon: faRotateLeft
    });
    if (!confirmed) {
      return;
    }
    const state = JSON.parse(this.initialState!);
    this.nodes = state.nodes;
    this.regions = state.regions;
    this.rotation = state.rotation;
    this.flipped = state.flipped;
    this.widthCm = state.widthCm;
    this.calculateWingsByCrown = !!state.calculateWingsByCrown;
    this.name = state.name;
    this.selectedId = null;
    this.undoStack = [];
    this.redoStack = [];
    this.cancelTool();
    this.dirty = false;
    this.status = this.translation.t('knives:editor.status.reverted');
    this.fitView();
  }

  /** Before replacing the current knife: true when there is nothing to lose or the user agrees to lose it. */
  private async confirmDiscard(): Promise<boolean> {
    if (!this.dirty) {
      return true;
    }
    return this.confirm_action.open_with_message({
      modalText: this.translation.t('knives:editor.dialogs.discard_text'),
      modalTitle: this.translation.t('knives:editor.dialogs.discard_title'),
      btnYesClass: "btn-danger",
      btnYesText: this.translation.t('knives:editor.dialogs.discard_yes'),
      btnYesIcon: faEraser
    });
  }

  // ---------------------------------------------------------------- source & tracing

  async onSourceSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      await this.loadSourceFile(file);
    }
  }

  onDragOver(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    this.dragOver = true;
  }

  onDragLeave(e: DragEvent) {
    // ignore leaving into a child element
    const related = e.relatedTarget as Node | null;
    if (!related || !(e.currentTarget as HTMLElement).contains(related)) {
      this.dragOver = false;
    }
  }

  async onDrop(e: DragEvent) {
    e.preventDefault();
    this.dragOver = false;
    const file = e.dataTransfer?.files[0];
    if (file) {
      await this.openFile(file);
    }
  }

  /** Ctrl+V of an image (screenshot, copied picture) or a copied file. Pasting into text fields is left alone. */
  @HostListener('window:paste', ['$event'])
  async onPaste(e: ClipboardEvent) {
    const target = e.target as HTMLElement;
    if (['INPUT', 'TEXTAREA'].includes(target?.tagName) || target?.isContentEditable) {
      return;
    }
    let file = e.clipboardData?.files[0];
    if (!file) {
      return;
    }
    e.preventDefault();
    // clipboard images come with a generic name such as "image.png"
    if (/^image\.(png|jpe?g)$/i.test(file.name)) {
      file = new File([file], this.translation.t('knives:editor.pasted_image') + '.' + file.name.split('.').pop(), { type: file.type });
    }
    await this.openFile(file);
  }

  private async openFile(file: File) {
    if (this.busy) return;
    if (/\.json$/i.test(file.name) || file.type === 'application/json') {
      await this.loadShapeFile(file);
    }
    else if (/\.(png|jpe?g|pdf)$/i.test(file.name) || /^image\/(png|jpeg)$|^application\/pdf$/.test(file.type)) {
      await this.loadSourceFile(file);
    }
    else {
      this.status = this.translation.t('knives:editor.status.unsupported_file', { name: file.name, type: file.type || this.translation.t('knives:editor.status.unknown_type') });
    }
  }

  private async loadSourceFile(file: File) {
    if (!(await this.confirmDiscard())) {
      return;
    }
    const replacing = this.nodes.length > 0 || !!this.source;
    this.busy = true;
    this.status = this.translation.t('knives:editor.status.loading_file', { name: file.name });
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        this.pdfData = await file.arrayBuffer();
        this.pdfPage = 1;
        await this.loadPdf();
      }
      else {
        this.pdfData = null;
        this.pdfPageCount = 0;
        const loaded = await loadImageFile(file);
        this.setSource(loaded.canvas, loaded.dpi);
      }
      this.sourceName = file.name;
      // a name typed before the first scan is kept; a replaced knife's name is not
      if (replacing || !this.name.trim()) {
        this.name = file.name.replace(/\.[^.]+$/, '');
      }
      this.traceFromSource();
      this.markImported();
    }
    catch (e) {
      this.status = this.translation.t('knives:editor.status.load_file_failed', { name: file.name, reason: e instanceof Error ? e.message : String(e) });
    }
    finally {
      this.busy = false;
    }
  }

  async onPdfPageChanged() {
    if (!this.pdfData) {
      return;
    }
    if (!(await this.confirmDiscard())) {
      this.pdfPage = this.loadedPdfPage;
      return;
    }
    this.busy = true;
    try {
      await this.loadPdf();
      this.traceFromSource();
      this.markImported();
    }
    finally {
      this.busy = false;
    }
  }

  private async loadPdf() {
    const loaded = await loadPdfPage(this.pdfData!, this.pdfPage);
    this.pdfPageCount = loaded.pageCount;
    this.loadedPdfPage = this.pdfPage;
    this.setSource(loaded.canvas, loaded.dpi);
  }

  private setSource(canvas: HTMLCanvasElement, dpi: number | null) {
    this.source = canvas;
    this.fileDpi = dpi;
    this.pivot = { x: canvas.width / 2, y: canvas.height / 2 };
    this.rotation = 0;
    this.flipped = false;
    this.autoThreshold = true;
    // about 1 px on a 1000 px image: keeps the knife's small steps while ignoring scan noise
    this.tolerance = Math.max(1, Math.round(Math.hypot(canvas.width, canvas.height) / 800 * 2) / 2);
  }

  traceFromSource() {
    if (!this.source) {
      return;
    }
    const scale = Math.min(1, MAX_TRACE_DIM / Math.max(this.source.width, this.source.height));
    const work = document.createElement('canvas');
    work.width = Math.round(this.source.width * scale);
    work.height = Math.round(this.source.height * scale);
    const workCtx = work.getContext('2d', { willReadFrequently: true })!;
    workCtx.drawImage(this.source, 0, 0, work.width, work.height);

    const result = traceOutline(workCtx.getImageData(0, 0, work.width, work.height), this.autoThreshold ? undefined : this.threshold);
    if (!result) {
      this.status = this.translation.t('knives:editor.status.no_shape');
      return;
    }
    this.usedAlpha = result.usedAlpha;
    this.threshold = result.threshold;
    this.contour = result.contour.map(p => ({ x: p.x / scale, y: p.y / scale }));
    this.refit();
  }

  /** Rebuilds the nodes from the traced contour (regions are reset). */
  refit() {
    if (!this.contour) {
      return;
    }
    this.saveUndo();
    const cornerWindow = Math.max(3, Math.round(5 * this.contour.length / 3000));
    this.nodes = fitOutline(this.contour, { tolerance: this.tolerance, cornerAngle: this.cornerAngle, cornerWindow })
      .map(n => ({ id: this.nextId++, ...n }));
    this.regions = {};
    this.selectedId = null;
    this.cancelTool();
    this.status = this.translation.t('knives:editor.status.traced', { count: this.nodes.length });
    this.fitView();
  }

  // ---------------------------------------------------------------- orientation

  /** Model point -> oriented frame (flip, then rotate around the pivot). */
  readonly toOriented = (p: Vec): Vec => {
    let x = p.x - this.pivot.x;
    const y = p.y - this.pivot.y;
    if (this.flipped) x = -x;
    const a = this.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return { x: x * c - y * s, y: x * s + y * c };
  };

  /** Horizontal to the left of the view, as a direction in the nodes' coordinates. */
  private horizontalLeft(): Vec {
    const a = this.fromOriented({ x: 0, y: 0 }), b = this.fromOriented({ x: -1, y: 0 });
    return { x: b.x - a.x, y: b.y - a.y };
  }

  private fromOriented(o: Vec): Vec {
    const a = -this.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    let x = o.x * c - o.y * s;
    const y = o.x * s + o.y * c;
    if (this.flipped) x = -x;
    return { x: x + this.pivot.x, y: y + this.pivot.y };
  }

  private toScreen(p: Vec): Vec {
    const o = this.toOriented(p);
    return { x: this.pan.x + o.x * this.zoom, y: this.pan.y + o.y * this.zoom };
  }

  private fromScreen(s: Vec): Vec {
    return this.fromOriented({ x: (s.x - this.pan.x) / this.zoom, y: (s.y - this.pan.y) / this.zoom });
  }

  setRotation(deg: number) {
    this.dirty = true;
    let r = ((Number(deg) || 0) % 360 + 360) % 360;
    if (r > 180) r -= 360;
    this.rotation = Math.round(r * 100) / 100;
    this.requestDraw();
  }

  rotateBy(deg: number) {
    this.setRotation(this.rotation + deg);
    this.fitView();
  }

  flip() {
    // mirror the current view horizontally: F·R(a) = R(-a)·F
    this.flipped = !this.flipped;
    this.setRotation(-this.rotation);
    this.fitView();
  }

  startStraighten() {
    this.cancelTool();
    this.tool = 'straighten';
    this.status = this.translation.t('knives:editor.status.straighten_first');
    this.requestDraw();
  }

  private applyStraighten(a: Vec, b: Vec) {
    const v = sub(b, a);
    if (this.flipped) v.x = -v.x;
    const angle = Math.atan2(v.y, v.x) * 180 / Math.PI;
    // pick the solution closest to the current rotation, so clicking right-to-left doesn't turn it upside down
    const candidates = [-angle, 180 - angle];
    const diff = (r: number) => Math.abs(((r - this.rotation) % 360 + 540) % 360 - 180);
    this.setRotation(diff(candidates[0]) <= diff(candidates[1]) ? candidates[0] : candidates[1]);
    this.status = this.translation.t('knives:editor.status.straightened', { angle: this.rotation });
    this.fitView();
  }

  // ---------------------------------------------------------------- regions

  startMark(key: RegionKey) {
    if (this.nodes.length < 3) {
      return;
    }
    this.cancelTool();
    this.tool = 'mark';
    this.markKey = key;
    this.status = this.translation.t('knives:editor.status.mark_start', { region: this.regionLabel(key) });
    this.requestDraw();
  }

  hasRegions(): boolean {
    return REGION_KEYS.some(k => this.regions[k]);
  }

  clearAllRegions() {
    if (!this.hasRegions()) return;
    this.saveUndo();
    this.cancelTool();
    this.regions = {};
    this.requestDraw();
  }

  clearRegion(key: RegionKey) {
    this.saveUndo();
    delete this.regions[key];
    this.requestDraw();
  }

  private completeMark(firstId: number, secondId: number) {
    const key = this.markKey!;
    const region = shortestRegion(this.nodes, firstId, secondId);
    const unitsPerCm = this.unitsPerCm();
    const width = unitsPerCm ? regionLength(this.nodes, region) / unitsPerCm : 0;
    if (key === 'top' && width > MAX_TOP_WIDTH_CM + 0.01) {
      // not marked: the Top stays as it was
      this.status = this.translation.t('knives:editor.status.top_too_wide', { max: MAX_TOP_WIDTH_CM, width: Math.round(width * 10) / 10 });
      this.toastService.showError(this.status);
      this.cancelTool();
      return;
    }
    this.regions[key] = region;
    this.deriveRegions();
    this.status = this.translation.t('knives:editor.status.marked', { region: this.regionLabel(key) });
    this.cancelTool();
  }

  /** Lefts and Rights default to the outline between their neighbours. */
  private deriveRegions() {
    const between = (a: KnifeRegion, b: KnifeRegion): KnifeRegion => {
      const r1 = { from: a.to, to: b.from }, r2 = { from: b.to, to: a.from };
      return regionLength(this.nodes, r1) <= regionLength(this.nodes, r2) ? r1 : r2;
    };
    const { l1, top, crown } = this.regions;
    if (l1 && top && !this.regions.lefts) this.regions.lefts = between(l1, top);
    if (top && crown && !this.regions.rights) this.regions.rights = between(top, crown);
  }

  // ---------------------------------------------------------------- node editing

  togglePoints() {
    // hidden points can't be dragged, so nothing stays selected
    if (!this.showPoints) {
      this.selectedId = null;
    }
    this.requestDraw();
  }

  get selectedNode(): KnifeNode | null {
    return this.nodes.find(n => n.id === this.selectedId) ?? null;
  }

  setSmooth() {
    const node = this.selectedNode;
    if (!node) return;
    this.saveUndo();
    node.smooth = true;
    if (node.hIn && node.hOut) {
      const dir = norm(sub(node.hOut, node.hIn));
      node.hOut = add(node.p, mul(dir, len(sub(node.hOut, node.p))));
      node.hIn = sub(node.p, mul(dir, len(sub(node.hIn, node.p))));
    }
    this.requestDraw();
  }

  setCorner() {
    const node = this.selectedNode;
    if (!node) return;
    this.saveUndo();
    node.smooth = false;
    this.requestDraw();
  }

  /** Both edges touching the selected point become straight lines. */
  makeStraight() {
    const i = indexOfId(this.nodes, this.selectedId ?? -1);
    if (i < 0) return;
    this.saveUndo();
    const n = this.nodes.length;
    const node = this.nodes[i];
    node.hIn = node.hOut = null;
    node.smooth = false;
    this.nodes[(i - 1 + n) % n].hOut = null;
    this.nodes[(i + 1) % n].hIn = null;
    this.requestDraw();
  }

  /** Both edges touching the selected point become curves, with handles to drag. */
  makeCurved() {
    const i = indexOfId(this.nodes, this.selectedId ?? -1);
    if (i < 0) return;
    this.saveUndo();
    const n = this.nodes.length;
    const node = this.nodes[i], prev = this.nodes[(i - 1 + n) % n], next = this.nodes[(i + 1) % n];
    node.hIn ??= lerp(node.p, prev.p, 1 / 3);
    node.hOut ??= lerp(node.p, next.p, 1 / 3);
    prev.hOut ??= lerp(prev.p, node.p, 1 / 3);
    next.hIn ??= lerp(next.p, node.p, 1 / 3);
    this.requestDraw();
  }

  deleteSelected() {
    const i = indexOfId(this.nodes, this.selectedId ?? -1);
    if (i < 0) return;
    if (this.nodes.length <= 3) {
      this.status = this.translation.t('knives:editor.status.min_points');
      return;
    }
    this.saveUndo();
    const id = this.nodes[i].id;
    const removed = REGION_KEYS.filter(k => this.regions[k]?.from === id || this.regions[k]?.to === id);
    removed.forEach(k => delete this.regions[k]);
    this.nodes.splice(i, 1);
    this.selectedId = null;
    this.status = removed.length ? this.translation.t('knives:editor.status.point_deleted_regions', { regions: removed.map(k => this.regionLabel(k)) }) : this.translation.t('knives:editor.status.point_deleted');
    this.requestDraw();
  }

  undo() {
    const snapshot = this.undoStack.pop();
    if (!snapshot) return;
    this.redoStack.push(JSON.stringify({ nodes: this.nodes, regions: this.regions }));
    this.applySnapshot(snapshot);
  }

  redo() {
    const snapshot = this.redoStack.pop();
    if (!snapshot) return;
    this.undoStack.push(JSON.stringify({ nodes: this.nodes, regions: this.regions }));
    this.applySnapshot(snapshot);
  }

  private applySnapshot(snapshot: string) {
    const state = JSON.parse(snapshot);
    this.nodes = state.nodes;
    this.regions = state.regions;
    this.selectedId = null;
    this.cancelTool();
    this.requestDraw();
  }

  private saveUndo() {
    // every edit of the outline or regions goes through here
    this.dirty = true;
    this.undoStack.push(JSON.stringify({ nodes: this.nodes, regions: this.regions }));
    this.redoStack = [];
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  cancelTool() {
    this.tool = 'edit';
    this.markKey = null;
    this.markFirstId = null;
    this.straightenFirst = null;
    this.requestDraw();
  }

  // ---------------------------------------------------------------- size & export

  /** L1 -> Crown width in model units, in the current orientation. */
  measuredWidth(): number | null {
    const span = measureSpan(this.nodes, this.regions, this.toOriented);
    return span ? span.right - span.left : null;
  }

  /** Model units per cm: from the entered width when possible, otherwise from the scan resolution. */
  unitsPerCm(): number | null {
    const measured = this.measuredWidth();
    if (measured && this.widthCm && this.widthCm > 0) {
      return measured / this.widthCm;
    }
    return this.fileDpi ? this.fileDpi / 2.54 : null;
  }

  /** The length of a marked region along the outline, in cm (null: the region is not marked, or the size in cm is not known yet). */
  regionCm(key: RegionKey): number | null {
    const region = this.regions[key];
    const unitsPerCm = this.unitsPerCm();
    return region && unitsPerCm ? regionLength(this.nodes, region) / unitsPerCm : null;
  }

  /** The width according to the scan resolution, as a hint for the user. */
  widthFromDpi(): number | null {
    const measured = this.measuredWidth();
    if (measured === null || !this.fileDpi) {
      return null;
    }
    return Math.round(measured / (this.fileDpi / 2.54) * 10) / 10;
  }

  get missingRegions(): string[] {
    return REGION_KEYS.filter(k => !this.regions[k]).map(k => this.regionLabel(k));
  }

  /** The knife as stored ({ id, name, data } with data in cm); null (with a status message) while incomplete. */
  getKnife(): Knife | null {
    if (!this.name.trim()) {
      this.status = this.translation.t('knives:editor.status.need_name');
      return null;
    }
    if (this.nodes.length < 3) {
      this.status = this.translation.t('knives:editor.status.no_outline');
      return null;
    }
    if (this.missingRegions.length) {
      this.status = this.translation.t('knives:editor.status.missing_regions', { regions: this.missingRegions });
      this.toastService.showError(this.status);
      document.getElementById('knife_regions_card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    }
    const measured = this.measuredWidth();
    if (!measured || !this.widthCm || this.widthCm <= 0) {
      this.status = this.translation.t('knives:editor.status.need_width');
      return null;
    }
    const data = bakeShape(this.nodes, this.regions, this.toOriented, this.flipped, measured / this.widthCm);
    // all regions were checked above
    return { id: this.knifeId ?? 0, name: this.name.trim(), width_cm: this.widthCm, calculate_wings_by_crown: this.calculateWingsByCrown, data: data as Knife['data'] };
  }

  exportShape() {
    const knife = this.getKnife();
    if (!knife) return;
    const name = knife.name.replace(/[\\/:*?"<>|]+/g, '_') + '.json';
    saveAs(new Blob([JSON.stringify(knife, null, 2)], { type: 'application/json' }), name);
    this.status = this.translation.t('knives:editor.status.exported', { name });
    this.dirty = false;
  }

  /** The knife on an A4 page in real size (title, width and outline only); null (with an error) while incomplete or when it is too big for the page. */
  private a4Sheet() {
    const knife = this.getKnife();
    if (!knife) return null;
    const title = `${knife.name} - ${this.translation.t('common:units.cm', { value: knife.width_cm })}`;
    const sheet = layoutKnifeSheet(knife, title);
    if (!sheet) {
      this.status = this.translation.t('knives:editor.status.too_big_for_a4');
      this.toastService.showError(this.status);
      return null;
    }
    return { knife, sheet };
  }

  /** Saves the knife's outline as a PDF of an A4 page, 1:1. */
  exportPdf() {
    const page = this.a4Sheet();
    if (!page) return;
    knifePdf(page.sheet).save(page.knife.name.replace(/[\\/:*?"<>|]+/g, '_') + '.pdf');
  }

  /** Prints the knife's outline on an A4 page, 1:1. */
  printOutline() {
    const page = this.a4Sheet();
    if (!page) return;
    printKnifeSheet(page.sheet);
  }

  // ---------------------------------------------------------------- database

  async saveToDatabase() {
    const knife = this.getKnife();
    if (!knife) return;
    this.busy = true;
    try {
      const response = await firstValueFrom(this.knivesService.save(knife));
      this.knifeId = response.knife.id;
      this.dirty = false;
      this.status = response.message;
      this.toastService.showSuccess(response.message);
      if (this.showDbList) {
        await this.loadKnivesList();
      }
    }
    catch (e) {
      const message = this.errorMessage(e);
      this.status = this.translation.t('knives:editor.status.save_failed', { reason: message });
      this.toastService.showError(message);
    }
    finally {
      this.busy = false;
    }
  }

  async toggleDbList() {
    this.showDbList = !this.showDbList;
    if (this.showDbList) {
      await this.loadKnivesList();
    }
  }

  private async loadKnivesList() {
    this.loadingList = true;
    try {
      // perPage 0: all of them
      const list = await firstValueFrom(this.knivesService.getKnives({ page: 1, perPage: 0 }));
      this.savedKnives = list.data;
      if (!this.savedKnives.some(k => k.id === this.dbSelection)) {
        this.dbSelection = this.savedKnives[0]?.id ?? null;
      }
    }
    catch (e) {
      this.status = this.translation.t('knives:editor.status.list_failed', { reason: this.errorMessage(e) });
    }
    finally {
      this.loadingList = false;
    }
  }

  async openFromDatabase() {
    const id = this.dbSelection;
    if (!id || !(await this.confirmDiscard())) {
      return;
    }
    this.busy = true;
    try {
      const knife = await firstValueFrom(this.knivesService.getKnife(id));
      if (!knife?.id) {
        throw new Error(this.translation.t('knives:editor.errors.not_found'));
      }
      this.loadKnife(knife, true);
      this.sourceName = '';
      this.showDbList = false;
      this.status = this.translation.t('knives:editor.status.opened', { name: knife.name });
    }
    catch (e) {
      this.status = this.translation.t('knives:editor.status.open_failed', { reason: this.errorMessage(e) });
    }
    finally {
      this.busy = false;
    }
  }

  /** Deletes the open knife from the database, then clears the editor. */
  async deleteFromDatabase() {
    const id = this.knifeId;
    if (!id) {
      return;
    }
    const confirmed = await this.confirm_action.open_with_message({
      modalTitle: this.translation.t('knives:editor.dialogs.delete_title'),
      modalText: this.translation.t('knives:editor.dialogs.delete_text', { name: this.name }),
      btnYesIcon: faTrashAlt,
      btnYesText: this.translation.t('knives:editor.dialogs.delete_yes'),
      btnYesClass: "btn-danger",
      reverseButtons: true
    });
    if (!confirmed) {
      return;
    }
    this.busy = true;
    try {
      const response = await firstValueFrom(this.knivesService.deleteKnife(id));
      this.clearAll();
      // the knife is gone: back to the list
      this.openedWithKnifeId = null;
      this.goBack(response.message, false);
    }
    catch (e) {
      const message = this.errorMessage(e);
      this.status = this.translation.t('knives:editor.status.delete_failed', { reason: message });
      this.toastService.showError(message);
    }
    finally {
      this.busy = false;
    }
  }

  private errorMessage(e: any): string {
    return e?.error?.message ?? e?.error?.error ?? e?.message ?? String(e);
  }

  async onShapeFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      await this.loadShapeFile(file);
    }
  }

  private async loadShapeFile(file: File) {
    if (!(await this.confirmDiscard())) {
      return;
    }
    try {
      const json = JSON.parse(await file.text());
      // { id, name, data }, or the older format with the drawing (and name) at the top level
      const knife: Knife = json?.data ? json : { id: 0, name: json?.name ?? '', width_cm: json?.width_cm, data: json };
      // a file isn't linked to a database record: saving it creates a new knife
      this.loadKnife(knife, false);
      this.sourceName = file.name;
      this.status = this.translation.t('knives:editor.status.loaded', { name: file.name });
    }
    catch (e) {
      this.status = this.translation.t('knives:editor.status.read_failed', { name: file.name, reason: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Loads a stored knife for editing; `fromDatabase` links the editor to its database record. */
  loadKnife(knife: Knife, fromDatabase: boolean) {
    const shape = knife?.data;
    if (!Array.isArray(shape?.nodes) || shape.nodes.length < 3) {
      throw new Error(this.translation.t('knives:editor.errors.not_a_knife_file'));
    }
    this.saveUndo();
    this.knifeId = fromDatabase ? knife.id : null;
    const toUnits = (p: Vec): Vec => mul(p, IMPORT_UNITS_PER_CM);
    this.nodes = shape.nodes.map(n => ({
      id: n.id, p: toUnits(n.p), hIn: n.hIn && toUnits(n.hIn), hOut: n.hOut && toUnits(n.hOut), smooth: !!n.smooth
    }));
    this.nextId = Math.max(...this.nodes.map(n => n.id)) + 1;
    this.regions = JSON.parse(JSON.stringify(shape.regions ?? {}));
    // older files kept the width inside the drawing
    this.widthCm = knife.width_cm ?? (shape as any).width_cm ?? null;
    this.calculateWingsByCrown = !!knife.calculate_wings_by_crown;
    this.name = knife.name ?? '';
    this.source = null;
    this.pdfData = null;
    this.pdfPageCount = 0;
    this.contour = null;
    this.fileDpi = IMPORT_UNITS_PER_CM * 2.54;
    this.pivot = { x: (shape.size_cm?.width ?? 0) * IMPORT_UNITS_PER_CM / 2, y: (shape.size_cm?.height ?? 0) * IMPORT_UNITS_PER_CM / 2 };
    this.rotation = 0;
    this.flipped = false;
    this.selectedId = null;
    this.cancelTool();
    this.fitView();
    this.markImported();
  }

  // ---------------------------------------------------------------- babies preview

  toggleBabies() {
    if (!this.showBabies) {
      if (this.missingRegions.length) {
        this.status = this.translation.t('knives:editor.status.preview_missing_regions', { regions: this.missingRegions });
        return;
      }
      if (!this.unitsPerCm()) {
        this.status = this.translation.t('knives:editor.status.preview_need_width');
        return;
      }
    }
    this.showBabies = !this.showBabies;
    this.fitView();
  }

  /** Why the babies preview can't be shown yet; null when it can. */
  get babiesBlockedReason(): string | null {
    if (this.nodes.length < 3) {
      return this.translation.t('knives:editor.blocked.load_first');
    }
    if (this.missingRegions.length) {
      return this.translation.t('knives:editor.blocked.missing_regions', { regions: this.missingRegions });
    }
    if (!this.unitsPerCm()) {
      return this.translation.t('knives:editor.blocked.need_width');
    }
    return null;
  }

  private previewBabies(): PreviewBaby[] {
    const unitsPerCm = this.unitsPerCm();
    if (!this.showBabies || !unitsPerCm) {
      return [];
    }
    return buildBabyPreview(this.nodes, this.regions, unitsPerCm, {
      lefts: this.previewLefts || 1, rights: this.previewRights || 1, crownSplit: this.previewCrownSplit || 1,
      horizontalLeft: this.horizontalLeft()
    });
  }

  // ---------------------------------------------------------------- mouse & keyboard

  onPointerDown(e: PointerEvent) {
    const s = this.eventPoint(e);
    this.editorCanvas.nativeElement.setPointerCapture(e.pointerId);

    if (e.button === 1 || e.button === 2) {
      this.drag = { kind: 'pan', last: s };
      return;
    }
    if (this.tool === 'straighten') {
      const m = this.fromScreen(s);
      if (!this.straightenFirst) {
        this.straightenFirst = m;
        this.status = this.translation.t('knives:editor.status.straighten_second');
      }
      else {
        const first = this.straightenFirst;
        this.cancelTool();
        this.applyStraighten(first, m);
      }
      this.requestDraw();
      return;
    }
    if (this.tool === 'mark') {
      // the Top is marked up to its longest (3 cm) where the click is further
      const end = this.markEnd(s);
      const id = end?.limit ? this.insertAt(end.limit) : this.pickOrInsertNode(s);
      if (id === null) {
        this.drag = { kind: 'pan', last: s };
        return;
      }
      if (this.markFirstId === null) {
        this.saveUndo();
        this.markFirstId = id;
        this.status = this.translation.t('knives:editor.status.mark_end', { region: this.regionLabel(this.markKey!) });
      }
      else if (id !== this.markFirstId) {
        this.completeMark(this.markFirstId, id);
        if (end?.limit) {
          // it is marked up to 3 cm, and the user is told why it is not where they clicked
          this.status = this.translation.t('knives:editor.status.top_too_wide', { max: MAX_TOP_WIDTH_CM, width: Math.round(end.requestedCm * 100) / 100 });
          this.toastService.showError(this.status);
        }
      }
      this.requestDraw();
      return;
    }

    if (!this.showPoints) {
      this.drag = { kind: 'pan', last: s };
      return;
    }
    const handle = this.hitHandle(s);
    if (handle) {
      this.drag = { kind: handle, id: this.selectedId!, undoSaved: false };
      return;
    }
    const node = this.hitNode(s);
    if (node) {
      this.selectedId = node.id;
      this.drag = { kind: 'node', id: node.id, undoSaved: false };
    }
    else {
      this.selectedId = null;
      this.drag = { kind: 'pan', last: s };
    }
    this.requestDraw();
  }

  onPointerMove(e: PointerEvent) {
    const s = this.eventPoint(e);
    this.cursor = s;
    const drag = this.drag;
    if (drag?.kind === 'pan') {
      this.pan = add(this.pan, sub(s, drag.last));
      drag.last = s;
    }
    else if (drag) {
      const node = this.nodes.find(n => n.id === drag.id);
      if (node) {
        if (!drag.undoSaved) {
          this.saveUndo();
          drag.undoSaved = true;
        }
        this.dragNode(node, drag.kind, this.fromScreen(s));
      }
    }
    if (drag || this.tool !== 'edit') {
      this.requestDraw();
    }
  }

  onPointerUp() {
    this.drag = null;
  }

  onPointerLeave() {
    this.cursor = null;
    this.requestDraw();
  }

  onDoubleClick(e: MouseEvent) {
    if (this.tool !== 'edit' || !this.showPoints) return;
    const s = this.eventPoint(e);
    if (this.hitNode(s)) return;
    const id = this.pickOrInsertNode(s);
    if (id !== null) {
      this.selectedId = id;
      this.status = this.translation.t('knives:editor.status.point_added');
      this.requestDraw();
    }
  }

  onWheel(e: WheelEvent) {
    e.preventDefault();
    this.zoomAround(this.eventPoint(e), Math.exp(-e.deltaY * 0.0015));
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) {
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        this.redo();
      }
      else {
        this.undo();
      }
    }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
    }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.selectedId !== null) {
        e.preventDefault();
        this.deleteSelected();
      }
    }
    else if (e.key === 'Escape') {
      this.cancelTool();
      this.selectedId = null;
      this.status = '';
    }
  }

  private dragNode(node: KnifeNode, kind: 'node' | 'hIn' | 'hOut', m: Vec) {
    if (kind === 'node') {
      const delta = sub(m, node.p);
      node.p = m;
      if (node.hIn) node.hIn = add(node.hIn, delta);
      if (node.hOut) node.hOut = add(node.hOut, delta);
      return;
    }
    node[kind] = m;
    const other = kind === 'hIn' ? 'hOut' : 'hIn';
    const otherHandle = node[other];
    if (node.smooth && otherHandle) {
      // keep the opposite handle aligned, at its own length
      const dir = norm(sub(node.p, m));
      node[other] = add(node.p, mul(dir, len(sub(otherHandle, node.p))));
    }
  }

  private eventPoint(e: MouseEvent): Vec {
    const rect = this.editorCanvas.nativeElement.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hitNode(s: Vec): KnifeNode | null {
    let best: KnifeNode | null = null, bestDist = HIT_RADIUS;
    for (const n of this.nodes) {
      const d = dist(this.toScreen(n.p), s);
      if (d <= bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  private hitHandle(s: Vec): 'hIn' | 'hOut' | null {
    const node = this.selectedNode;
    if (!node) return null;
    if (node.hIn && dist(this.toScreen(node.hIn), s) <= HIT_RADIUS) return 'hIn';
    if (node.hOut && dist(this.toScreen(node.hOut), s) <= HIT_RADIUS) return 'hOut';
    return null;
  }

  /** The closest point on the outline (segment index and parameter), if within reach. */
  private hitSegment(s: Vec): { index: number; t: number; point: Vec } | null {
    let best: { index: number; t: number; point: Vec } | null = null;
    let bestDist = HIT_RADIUS;
    for (let i = 0; i < this.nodes.length; i++) {
      const b = segment(this.nodes, i);
      if (isStraight(this.nodes, i)) {
        const a = this.toScreen(b[0]), c = this.toScreen(b[3]);
        const ac = sub(c, a);
        const l2 = ac.x * ac.x + ac.y * ac.y;
        const t = l2 ? Math.max(0, Math.min(1, ((s.x - a.x) * ac.x + (s.y - a.y) * ac.y) / l2)) : 0;
        const d = dist(lerp(a, c, t), s);
        if (d <= bestDist) {
          bestDist = d;
          best = { index: i, t, point: lerp(b[0], b[3], t) };
        }
        continue;
      }
      const STEPS = 100;
      for (let k = 0; k <= STEPS; k++) {
        const p = bezierPoint(b, k / STEPS);
        const d = dist(this.toScreen(p), s);
        if (d <= bestDist) {
          bestDist = d;
          best = { index: i, t: k / STEPS, point: p };
        }
      }
    }
    return best;
  }

  /** Id of the node under the cursor, or of a new node inserted on the outline there. */
  /** A node at a place on the outline (a segment and t along it), inserted unless it is where a node already is. */
  private insertAt(at: { index: number; t: number }): number {
    const n = this.nodes.length;
    if (at.t <= 1e-6) return this.nodes[at.index].id;
    if (at.t >= 1 - 1e-6) return this.nodes[(at.index + 1) % n].id;
    this.saveUndo();
    return splitSegment(this.nodes, at.index, at.t, this.nextId++).id;
  }

  /**
   * While marking a region, with the first point set: where a click at `s` would end it, and how far that is from the first point along
   * the outline, in cm. The Top can't be longer than MAX_TOP_WIDTH_CM: then `limit` is the place on the outline at that length, and it
   * is the point and the length that count. Null when there is no first point, nothing is under the mouse or the scale isn't known.
   */
  private markEnd(s: Vec): { point: Vec; cm: number; requestedCm: number; limit: { index: number; t: number } | null } | null {
    const first = this.markFirstId;
    const unitsPerCm = this.unitsPerCm();
    if (first === null || !this.markKey || !unitsPerCm) return null;
    const node = this.hitNode(s);
    const hit = node ? null : this.hitSegment(s);
    if (!node && (!hit || hit.t <= 0 || hit.t >= 1)) return null;
    const copy = cloneNodes(this.nodes);
    const endId = node ? node.id : splitSegment(copy, hit!.index, hit!.t, -1).id;
    if (endId === first) return null;
    const region = shortestRegion(copy, first, endId);
    const cm = regionLength(copy, region) / unitsPerCm;
    const point = node ? node.p : hit!.point;
    if (this.markKey === 'top' && cm > MAX_TOP_WIDTH_CM + 1e-6) {
      const limit = pointAlong(this.nodes, first, region.from === first, MAX_TOP_WIDTH_CM * unitsPerCm);
      if (limit) {
        return { point: limit.point, cm: MAX_TOP_WIDTH_CM, requestedCm: cm, limit };
      }
    }
    return { point, cm, requestedCm: cm, limit: null };
  }

  private pickOrInsertNode(s: Vec): number | null {
    const node = this.hitNode(s);
    if (node) return node.id;
    const hit = this.hitSegment(s);
    if (!hit || hit.t <= 0 || hit.t >= 1) return null;
    this.saveUndo();
    return splitSegment(this.nodes, hit.index, hit.t, this.nextId++).id;
  }

  // ---------------------------------------------------------------- drawing

  fitView() {
    const canvas = this.editorCanvas?.nativeElement;
    if (!canvas || !canvas.clientWidth) return;
    let pts = [...outlineSamples(this.nodes), ...this.previewBabies().flatMap(b => b.corners)];
    if (!pts.length && this.source) {
      pts = [{ x: 0, y: 0 }, { x: this.source.width, y: 0 }, { x: 0, y: this.source.height }, { x: this.source.width, y: this.source.height }];
    }
    if (!pts.length) return;
    const o = pts.map(this.toOriented);
    const minX = Math.min(...o.map(p => p.x)), maxX = Math.max(...o.map(p => p.x));
    const minY = Math.min(...o.map(p => p.y)), maxY = Math.max(...o.map(p => p.y));
    const margin = 50;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    this.zoom = Math.min((w - 2 * margin) / ((maxX - minX) || 1), (h - 2 * margin) / ((maxY - minY) || 1));
    this.pan = { x: w / 2 - this.zoom * (minX + maxX) / 2, y: h / 2 - this.zoom * (minY + maxY) / 2 };
    this.viewFitted = true;
    this.requestDraw();
  }

  zoomBy(factor: number) {
    const canvas = this.editorCanvas.nativeElement;
    this.zoomAround({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, factor);
  }

  private zoomAround(s: Vec, factor: number) {
    const zoom = Math.min(50, Math.max(0.01, this.zoom * factor));
    // keep the point at s in place
    this.pan = sub(s, mul(sub(s, this.pan), zoom / this.zoom));
    this.zoom = zoom;
    this.requestDraw();
  }

  private resizeCanvas() {
    const canvas = this.editorCanvas.nativeElement;
    this.dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * this.dpr);
    canvas.height = Math.round(canvas.clientHeight * this.dpr);
    if (!this.viewFitted) {
      this.fitView();
    }
    this.draw();
  }

  requestDraw() {
    if (this.redrawPending) return;
    this.redrawPending = true;
    this.ngZone.runOutsideAngular(() => requestAnimationFrame(() => {
      this.redrawPending = false;
      this.draw();
    }));
  }

  private draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const canvas = this.editorCanvas.nativeElement;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.backcolor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.source && this.showImage) {
      ctx.save();
      ctx.globalAlpha = this.imageOpacity;
      ctx.translate(this.pan.x, this.pan.y);
      ctx.scale(this.zoom, this.zoom);
      ctx.rotate(this.rotation * Math.PI / 180);
      ctx.scale(this.flipped ? -1 : 1, 1);
      ctx.translate(-this.pivot.x, -this.pivot.y);
      ctx.drawImage(this.source, 0, 0);
      ctx.restore();
    }

    if (this.nodes.length >= 2) {
      const outline = new Path2D();
      const start = this.toScreen(this.nodes[0].p);
      outline.moveTo(start.x, start.y);
      this.nodes.forEach((_, i) => this.addSegmentToPath(outline, i));
      outline.closePath();
      ctx.fillStyle = 'rgba(13, 110, 253, 0.08)';
      ctx.fill(outline);
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 1.5;
      ctx.stroke(outline);

      const babies = this.previewBabies();
      this.drawBabies(babies);
      this.drawRegions(!babies.length);
      this.drawGuides(babies);
      this.drawWidth();
      this.drawNodes();
    }
    this.drawToolOverlay();
  }

  private addSegmentToPath(path: Path2D, i: number) {
    const b = segment(this.nodes, i).map(p => this.toScreen(p));
    if (isStraight(this.nodes, i)) {
      path.lineTo(b[3].x, b[3].y);
    }
    else {
      path.bezierCurveTo(b[1].x, b[1].y, b[2].x, b[2].y, b[3].x, b[3].y);
    }
  }

  private drawBabies(babies: PreviewBaby[]) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const baby of babies) {
      const c = baby.corners.map(p => this.toScreen(p));
      ctx.beginPath();
      ctx.moveTo(c[0].x, c[0].y);
      c.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 193, 7, 0.12)';
      ctx.fill();
      ctx.strokeStyle = this.color;
      ctx.stroke();

      const center = mul(c.reduce((a, b) => add(a, b), { x: 0, y: 0 }), 1 / 4);
      const outer = lerp(c[1], c[2], 0.5);
      const lengthPos = add(outer, mul(norm(sub(outer, lerp(c[0], c[3], 0.5))), 10));
      ctx.fillStyle = this.color;
      ctx.font = '11px Arial';
      ctx.fillText(baby.label, center.x, center.y);
      ctx.fillText(String(baby.length), lengthPos.x, lengthPos.y);
    }
    ctx.restore();
  }

  private drawRegions(showLabels: boolean) {
    const ctx = this.ctx;
    const anchors = this.nodes.map(n => this.toScreen(n.p));
    const centroid = mul(anchors.reduce((a, b) => add(a, b), { x: 0, y: 0 }), 1 / anchors.length);

    for (const key of REGION_KEYS) {
      const region = this.regions[key];
      if (!region) continue;
      const segs = regionSegments(this.nodes, region);
      if (!segs.length) continue;
      const path = new Path2D();
      const start = this.toScreen(this.nodes[segs[0]].p);
      path.moveTo(start.x, start.y);
      segs.forEach(i => this.addSegmentToPath(path, i));
      ctx.save();
      ctx.strokeStyle = REGION_INFO[key].color;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.75;
      ctx.stroke(path);
      ctx.restore();

      if (!showLabels) continue;
      // label, pushed outward from the middle of the region
      const samples = sampleRegion(this.nodes, region).map(p => this.toScreen(p));
      const mid = samples[Math.floor(samples.length / 2)];
      const pos = add(mid, mul(norm(sub(mid, centroid)), 22));
      this.drawLabel(this.regionLabel(key), pos, REGION_INFO[key].color);
    }
  }

  private drawLabel(text: string, pos: Vec, color: string) {
    const ctx = this.ctx;
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(pos.x - w / 2, pos.y - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, pos.x, pos.y);
  }

  /**
   * Two dashed guide lines over the knife: a vertical one in the middle of the knife, and a horizontal one from the L1 region to the Crown
   * region. The horizontal one is at a height where both regions are (the middle of where they overlap); when they do not overlap, it is
   * in the middle between them, and then it can't touch both.
   * The lines reach a little beyond the knife on all sides, and beyond the babies when they are previewed.
   */
  private drawGuides(babies: PreviewBaby[]) {
    const outline = outlineSamples(this.nodes).map(this.toOriented);
    if (outline.length < 3) return;
    const ctx = this.ctx;
    const toPx = (p: Vec): Vec => ({ x: this.pan.x + p.x * this.zoom, y: this.pan.y + p.y * this.zoom });
    ctx.save();
    ctx.strokeStyle = GUIDE_COLOR;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();

    const xs = outline.map(p => p.x), ys = outline.map(p => p.y);
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    // how far the lines reach: the knife and the babies, and a bit more
    const reached = outline.concat(babies.flatMap(baby => baby.corners.map(this.toOriented)));
    const extra = 24 / this.zoom;
    const left = Math.min(...reached.map(p => p.x)) - extra, right = Math.max(...reached.map(p => p.x)) + extra;
    const above = Math.min(...reached.map(p => p.y)) - extra, below = Math.max(...reached.map(p => p.y)) + extra;
    const top = toPx({ x: centerX, y: above }), bottom = toPx({ x: centerX, y: below });
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);

    if (this.regions.l1 && this.regions.crown) {
      const l1 = sampleRegion(this.nodes, this.regions.l1).map(this.toOriented);
      const crown = sampleRegion(this.nodes, this.regions.crown).map(this.toOriented);
      if (l1.length && crown.length) {
        const range = (pts: Vec[]) => ({ min: Math.min(...pts.map(p => p.y)), max: Math.max(...pts.map(p => p.y)) });
        const a = range(l1), b = range(crown);
        const low = Math.max(a.min, b.min), high = Math.min(a.max, b.max);
        const y = low <= high ? (low + high) / 2 : (a.max < b.min ? (a.max + b.min) / 2 : (b.max + a.min) / 2);
        const from = toPx({ x: left, y });
        const to = toPx({ x: right, y });
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Dimension line under the shape, from L1 to the Crown. */
  private drawWidth() {
    const span = measureSpan(this.nodes, this.regions, this.toOriented);
    if (!span) return;
    const maxY = Math.max(...outlineSamples(this.nodes).map(p => this.toOriented(p).y));
    const y = this.pan.y + maxY * this.zoom + 24;
    const x1 = this.pan.x + span.left * this.zoom, x2 = this.pan.x + span.right * this.zoom;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, y); ctx.lineTo(x2, y);
    ctx.moveTo(x1, y - 6); ctx.lineTo(x1, y + 6);
    ctx.moveTo(x2, y - 6); ctx.lineTo(x2, y + 6);
    ctx.stroke();
    ctx.setLineDash([3, 3]);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(x1, y); ctx.lineTo(x1, y - 30);
    ctx.moveTo(x2, y); ctx.lineTo(x2, y - 30);
    ctx.stroke();
    ctx.restore();
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = this.color;
    ctx.fillText(this.widthCm ? this.translation.t('common:units.cm', { value: this.widthCm }) : this.translation.t('knives:editor.canvas.width_unknown'), (x1 + x2) / 2, y + 6);
  }

  private drawNodes() {
    const ctx = this.ctx;
    const selected = this.selectedNode;
    if (selected && this.tool === 'edit') {
      const p = this.toScreen(selected.p);
      for (const h of [selected.hIn, selected.hOut]) {
        if (!h) continue;
        const hs = this.toScreen(h);
        ctx.strokeStyle = '#0d6efd';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(hs.x, hs.y);
        ctx.stroke();
        ctx.fillStyle = '#0d6efd';
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, 4, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    for (const n of this.nodes) {
      const isSelected = n.id === this.selectedId || n.id === this.markFirstId;
      // with points hidden, only the start of a region being marked is shown
      if (!this.showPoints && !isSelected) continue;
      const s = this.toScreen(n.p);
      ctx.fillStyle = isSelected ? '#0d6efd' : this.backcolor;
      ctx.strokeStyle = isSelected ? '#0d6efd' : this.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (n.smooth) {
        ctx.arc(s.x, s.y, 4, 0, 2 * Math.PI);
      }
      else {
        ctx.rect(s.x - 4, s.y - 4, 8, 8);
      }
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawToolOverlay() {
    const ctx = this.ctx;
    if (this.tool === 'straighten' && this.straightenFirst) {
      const a = this.toScreen(this.straightenFirst);
      ctx.save();
      ctx.strokeStyle = '#dc3545';
      ctx.fillStyle = '#dc3545';
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (this.cursor) ctx.lineTo(this.cursor.x, this.cursor.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(a.x, a.y, 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
    }
    if (this.tool === 'mark' && this.markKey && this.cursor) {
      // preview where the click would land on the outline
      const end = this.markEnd(this.cursor);
      const node = this.hitNode(this.cursor);
      const point = end ? end.point : node ? node.p : this.hitSegment(this.cursor)?.point;
      if (point) {
        const s = this.toScreen(point);
        ctx.strokeStyle = REGION_INFO[this.markKey].color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 7, 0, 2 * Math.PI);
        ctx.stroke();
        if (end) {
          // the length from the first point, along the outline, next to the mouse
          const text = this.translation.t('common:units.cm_fixed', { value: end.cm });
          ctx.save();
          ctx.font = 'bold 14px Arial';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const x = this.cursor.x + 16, y = this.cursor.y - 16, w = ctx.measureText(text).width;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillRect(x - 4, y - 11, w + 8, 22);
          ctx.strokeStyle = REGION_INFO[this.markKey].color;
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 4, y - 11, w + 8, 22);
          ctx.fillStyle = '#212529';
          ctx.fillText(text, x, y);
          ctx.restore();
        }
      }
    }
  }
}
