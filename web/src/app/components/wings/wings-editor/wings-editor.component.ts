import { AfterViewInit, ChangeDetectionStrategy, Component, DoCheck, ElementRef, EventEmitter, HostListener, Input, Output, OnChanges, OnDestroy, OnInit, SimpleChanges, viewChild, ViewChild, inject } from '@angular/core';
import { ConfirmationDialogComponent } from '../../common/confirmation-dialog/confirmation-dialog.component';
import { faArrowLeft, faArrowUp, faEraser, faL, faRotateLeft, faRotateRight, faSave, faTimesCircle, faTrashAlt, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { KnifeListItem, Wing, WingBaby, WingsListItem } from '../../../../types';
import { FormsModule, NgForm } from '@angular/forms';
import { WingsService } from '../../../services/wings.service';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DecimalPipe, NgFor, NgIf, PlatformLocation, NgClass, AsyncPipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { WingsBabiesTableComponent } from '../wings-babies-table/wings-babies-table.component';
import { WingDiagramComponent } from '../wing-diagram/wing-diagram.component';
import { WingBabyEdit, applyBabyEdit, followTop } from '../wing-diagram/wing-baby-edit';
import { PrefixPipe } from "../../../utils/pipes/prefix-pipe";
import { BabiesLengthPickerComponent } from "../../babies/babies-length-picker/babies-length-picker.component";
import { BabyLengthModalComponent } from '../baby-length-modal/baby-length-modal.component';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { ToastService } from '../../../services/toast.service';
import { HasUnsavedChanges } from '../../../guards/unsaved-changes-guard';
import { EMPTY, empty, Observable, tap } from 'rxjs';
import { UnsavedChangesDialogComponent } from '../../common/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { UnsavedNavigationConfirmationService } from '../../../services/unsaved-navigation-confirmation.service';
import { NavigatedMessageComponent } from '../../common/navigated-message/navigated-message.component';
import { StateService } from '../../../services/state.service';
import { SortBabiesPipe } from '../../../utils/pipes/sort-babies-pipe';
import { CrownEditorComponent } from "../crown-editor/crown-editor.component";
import { CustomerPickerComponent } from '../../customers/customer-picker/customer-picker.component';
import { SaveChangesButtonComponent } from "../../common/save-changes-button/save-changes-button.component";
import { UsersService } from '../../../services/users.service';
import { FilterPipe } from "../../../utils/pipes/filter-pipe";
import { LengthPipe } from '../../../utils/pipes/length-pipe';
import { NgSelectModule } from '@ng-select/ng-select';
import { KnivesService } from '../../../services/knives.service';
import { knifeSvgOutline } from '../knife-editor/knife-render';
import { CustomersService } from '../../../services/customers.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslationKey } from '../../../i18n/translation-keys';
import { DIAGRAM_PAGE, composeDiagramPages } from '../../customers/order-editor/order-diagram-page';
import { printWingPages, wingPdf } from './wing-print';

@Component({
  selector: 'app-wings-editor',
  standalone: true,
  imports: [TranslatePipe, ConfirmationDialogComponent, FormsModule, NgIf, NgFor, FaIconComponent, WingsBabiesTableComponent,
    WingDiagramComponent, PrefixPipe, BabiesLengthPickerComponent, BabyLengthModalComponent, CustomerPickerComponent,
    UnsavedChangesDialogComponent, DecimalPipe, SortBabiesPipe, CrownEditorComponent, ModalDialogComponent,
    NgClass, SaveChangesButtonComponent, AsyncPipe, FilterPipe, LengthPipe, NgSelectModule ],
  templateUrl: './wings-editor.component.html',
  styleUrl: './wings-editor.component.scss',/*
  changeDetection: ChangeDetectionStrategy.OnPush*/
  
})
export class WingsEditorComponent extends NavigatedMessageComponent implements OnInit, AfterViewInit,/*, OnDestroy*/ HasUnsavedChanges, OnChanges, DoCheck {
  private translation = inject(TranslationService);


  faSave: IconDefinition = faSave;
  faTrashAlt:IconDefinition = faTrashAlt;
  faArrowLeft:IconDefinition = faArrowLeft;
  faTimesCircle:IconDefinition = faTimesCircle;
  faArrowUp: IconDefinition = faArrowUp;
  faRotateRight: IconDefinition = faRotateRight;
  faEraser: IconDefinition = faEraser;
  faRotateLeft: IconDefinition = faRotateLeft;
  private title_key: TranslationKey = 'wings:editor.title_create';
  /** the title in the language in use: it follows a language change */
  get title(): string { return this.translation.t(this.title_key); }
  is_new_wing: Boolean = true;

  crown_units: number = 0;
  crown_length: number = 0;
  total_wing_height: number = 0;

  @ViewChild("diagram") diagram!: WingDiagramComponent;
  @ViewChild("wingName", { read: ElementRef }) wingName!: ElementRef;
  @ViewChild('wingForm') wingForm!: NgForm;
  //@ViewChild('delete_confirmation') delete_confirmation!: ConfirmationDialogComponent;
  @ViewChild('confirm_action') confirm_action!: ConfirmationDialogComponent;
  @ViewChild("btn_save", { read: ElementRef }) btn_save!: ElementRef;
  /** Saving and deleting a wing need their permissions (the server refuses them otherwise): the buttons are for users who have them. */
  get can_edit(): boolean { return this.usersService.can('U', 'wings', 'wings_through_orders'); }
  get can_delete(): boolean { return this.usersService.can('D', 'wings', 'wings_through_orders'); }
  @ViewChild("top_picker") top_picker!: BabiesLengthPickerComponent;
  @ViewChild('unsaved_changes_dialog') unsaved_changes_dialog!: UnsavedChangesDialogComponent;
  //@ViewChild("length_editor") length_editor! :ModalDialogComponent;
  @ViewChild("length_editor") length_editor! :BabyLengthModalComponent;
  @ViewChild("crown_editor_dialog") crown_editor_dialog! :ModalDialogComponent;

  @ViewChild("crown_size", { read: ElementRef }) crown_size!: ElementRef;
  @ViewChild("crown_picker") crown_picker!: BabiesLengthPickerComponent;
  @ViewChild("diagram_container", { read: ElementRef }) diagram_container!: ElementRef;
  @ViewChild("wing_preview", { read: ElementRef }) wing_preview!: ElementRef;
  @ViewChild("chk_connect_wing_to_customers", { read: ElementRef }) chk_connect_wing_to_customers!: ElementRef;

  @Input() wing: Wing = {
    id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
    crown_width: null, split_l1: 1, babies: [], customers: []
  };
  unedited_wing: Wing = {
    id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
    crown_width: null, split_l1: 1, babies: [], customers: []
  };
  /** The save button next to Reset (shown when the titles and buttons are off, i.e. in a dialog) was clicked: the dialog confirms and saves. */
  @Output() saveRequested = new EventEmitter<void>();
  @Input() stretch_width: boolean = false;
  @Input() show_titles_buttons: boolean = true;
  @Input() show_only_custom_knives: boolean = false;
  @Input() custom_knife_lengths: { length: number, count: number }[] = [];
  wing_id: number = 0;
  wings: WingsListItem[] = [];
  knives: KnifeListItem[] = [];         // the knife selector's options
  private allKnives: KnifeListItem[] = [];
  private customerKnifeIds: Set<number> | null = null;   // set when editing a customer's wing (c_id)
  customer_id: number= 0;

  crown_babies_options = Array(5).fill(0).map((_, i)=> i+1);
  SplitL1_options = Array(4).fill(0).map((_, i)=> i+1);

  user$ = this.usersService.user$;

  // for opening the unsave changes dialog
  private confirmResult: boolean | null = null;

  // undo / redo: the wing as text, before each change (a burst of quick changes, like typing the name or dragging a slider, is one step)
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private currentSnapshot: string | null = null;     // the wing as it is now
  private loadedSnapshot: string | null = null;      // the wing as it was loaded: undoing back to it leaves the form unchanged
  private lastChangeAt = 0;

  constructor(
    private wingsService: WingsService, 
    activatedRoute: ActivatedRoute, 
    private _location: PlatformLocation,
    private unsavedNavigationConfirmationService: UnsavedNavigationConfirmationService,
    router: Router, 
    stateService: StateService,
    toastService: ToastService,
    private usersService: UsersService,
    private knivesService: KnivesService,
    private customersService: CustomersService
  ){
      super(toastService, stateService, router, activatedRoute);
  }

  hasUnsavedChanges(): Observable<boolean> | Promise<boolean> | boolean {
    return this.unsavedNavigationConfirmationService.handle({
      hasChanges: () =>
        (!this.wingForm.pristine),

      saveFn: () => this.wingsService.saveWing(this.wing),

      confirmationDialog: this.unsaved_changes_dialog
    });
  }

  ngOnInit(): void {
    this.customer_id = Number(this.activatedRoute.snapshot.queryParamMap.get('c_id'));
    this.knivesService.getKnives({ page: 0, perPage: 0 }, true).subscribe({   // with the shapes, for the pictures in the selector
      next: (knives) => {
        this.allKnives = knives.data;
        this.knifeShapes = Object.fromEntries(knives.data.map(k => [k.id, knifeSvgOutline(k)]));
        this.updateKnifeOptions();
      },
      error: () => {}
    });
    // a customer's wing can use only the knives assigned to that customer
    if(this.customer_id && this.customer_id > 0){
      this.customersService.getCustomer(this.customer_id).subscribe({
        next: (customer) => {
          this.customerKnifeIds = new Set((customer?.knives ?? []).map(k => k.id));
          this.updateKnifeOptions();
        },
        error: () => {}
      });
    }
    //alert(this.customer_id);
    this.wingsService.getWings({ page: 0, perPage: 0 }).subscribe(wingsListInfo => {
      this.wings = wingsListInfo.data.sort((w1:WingsListItem, w2:WingsListItem) => {
        //this.console.log(w1.name);
        const w1_len = w1.name.match(/[^\d]*(\d*)[^\d]*/);
        const w2_len = w2.name.match(/[^\d]*(\d*)[^\d]*/);
        if(w1_len && w2_len && w1_len.length > 1 && w2_len.length > 1){
          return Number(w2_len[1]) - Number(w1_len[1]);
        }
        else {
          return 0;
        }
      });
    });    

    // An editor embedded in another page (e.g. the hat calculator) edits the wing it was given: the "id" of the page's
    // address belongs to that page (on the customer page it is the customer's id), not to a wing
    if(!this.show_titles_buttons){
      this.is_new_wing = !(this.wing && this.wing.id > 0);
      this.wing_id = this.wing?.id ?? 0;     // the babies edited here belong to this wing
      return;
    }

    this.is_new_wing = (!this.activatedRoute.snapshot.queryParamMap.has('id') && (this.wing && this.wing.id == 0));
    if(!this.is_new_wing)
    {
      this.title_key = 'wings:editor.title_edit';
      this.is_new_wing = false;
      this.wing_id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));
      this.getWing(this.wing_id);
    }
    else {
      this.wing = {
        id: 0,
        name: '',
        knife: 0,
        babies: [],
        crown_width: null,
        split_l1: 1,
        allow_shortening_babies_in_pairs: false,
        customers: []
      };
      if(this.customer_id && this.customer_id > 0){
        this.wing.customers.push({ id: this.customer_id, name: "", is_demo_customer: false });
      }
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if(changes["wing"] && changes["wing"]["currentValue"]) {
      this.loadWing(changes["wing"] && changes["wing"]["currentValue"])
    }
  }

  async copyFromWing(wing_id: number){
    let override_wing = true;
    const current_wing_name = this.wing?.name || "";
    const current_customers = this.wing?.customers ?? [];   // the copy leaves the assigned customers as they are

    if(!this.wingForm.pristine){
      const wing_name = this.wings.find(w => w.id == wing_id)?.name || wing_id;
      override_wing = await this.confirm_action.open_with_message({
        modalText: this.translation.t('wings:editor.dialogs.override_text', { name: wing_name }),
        modalTitle: this.translation.t('wings:editor.dialogs.override_title'),
        btnYesClass: "btn-success",
        btnYesText: this.translation.t('wings:editor.dialogs.override_yes'),
        btnSaveIcoMoonIcon: "icon-feather-wing"
      });
    }

    if(override_wing){
      this.wingsService.getWing(wing_id).subscribe(
        {
          next: (wing: Wing) => {
            wing.name = current_wing_name;
            wing.customers = current_customers;
            this.loadWing(wing, false);   // a change that can be undone
          },
          error: (error) => {
            console.log(error);
          }
        }
      );
    }
  }

  async reset_wing(){
    const current_wing_name = this.wing?.name || "";
    let override_wing = true;

    if(this.wing && this.wing.babies.length > 0){
      override_wing = await this.confirm_action.open_with_message({
        modalText: this.translation.t('wings:editor.dialogs.reset_text'),
        modalTitle: this.translation.t('wings:editor.dialogs.reset_title'),
        btnYesClass: "btn-danger",
        btnYesText: this.translation.t('wings:editor.dialogs.reset_yes'),
        btnYesIcon: faEraser
      });
    }
    if(override_wing && this.wing){
      this.wing = {
        id: this.wing.id,
        name: current_wing_name,
        knife: 0,
        babies: [],
        crown_width: null,
        split_l1: 1,
        allow_shortening_babies_in_pairs: false,
        customers: []
      };
      this.applyDefaultKnife();
    }
  }

  getWing(id: number){
    this.wingsService.getWing(id).subscribe(
    {
      next: (wing: Wing) => {
        this.loadWing(wing);
      },
      error: (error) => {
        console.log(error);
      }
    })
  }

  loadWing(wing: Wing, startHistory: boolean = true){
    this.wing = wing;
    if(startHistory){
      this.startHistory();
    }
    this.unedited_wing = {...this.wing, babies: [...(this.wing && this.wing.babies ? this.wing.babies : []) ] };
    let crownBabies = (this.wing && this.wing.babies) ? this.wing.babies.filter((b) => b.position.startsWith("C")) : [];
    this.crown_units = crownBabies.length;
    this.crown_length = (crownBabies.length > 0)? crownBabies[0].length: 0;
    this.calculate_total_wing_height();
    this.updateKnifeOptions();
  }

  /** A new wing starts with the straight knife selected (or the first knife of the list, when there is no straight one). */
  private applyDefaultKnife(){
    if(!this.is_new_wing || !this.show_titles_buttons || !this.wing || this.wing.knife_id || this.knives.length == 0){
      return;
    }
    if(this.customer_id > 0 && this.customerKnifeIds === null){
      return;   // the customer's knives are not known yet
    }
    const knife = this.knives.find(k => /straight/i.test(k.name)) ?? this.knives[0];
    this.wing.knife_id = knife.id;
    this.wing.knife = knife.width_cm;
    this.calculate_total_wing_height();
    if(this.undoStack.length == 0){
      this.startHistory();   // the default is where undo ends, not a change of the user
    }
  }

  // the knives to pick from: all of them, or the customer's (c_id) knives.
  // The wing's current knife is kept, so it still shows even if it's not one of the customer's knives
  updateKnifeOptions(){
    const current = this.wing?.knife_id;
    this.knives = this.customerKnifeIds
      ? this.allKnives.filter(k => this.customerKnifeIds!.has(k.id) || k.id == current)
      : this.allKnives;
    this.applyDefaultKnife();
  }

  calculate_total_wing_height(){
    if(this.wing){
      this.total_wing_height = this.wing.knife;
      const L1 = (this.wing && this.wing.babies) ? this.wing.babies.find(b => b.position.toUpperCase()=="L1") : null;
      const C1 = (this.wing && this.wing.babies) ? this.wing.babies.find(b => b.position.toUpperCase()=="C1") : null;
      const L1_len = (L1)? L1.length : 0;
      const C1_len = (C1)? C1.length : 0;
      this.total_wing_height += (L1_len + C1_len);
    }
  }

  babies_length_clicked() {
    this.calculate_total_wing_height();
    this.wingForm.form.markAsDirty();
  }

  babyLengths(pos: string){
    if(this.wing){
      return (this.wing && this.wing.babies) ? this.wing.babies.filter((b)=> b.position.startsWith(pos) ).map((b)=> b.length) : [];
    }
    return [];
  }

  //get the length to the picker
  get_top() :number {
    if(this.wing){
      let tops = (this.wing && this.wing.babies) ? this.wing.babies.filter(b => b.position == "TOP") : [];
      return (tops.length == 0)? 0: tops[0].length;
    }
    return 0;
  }
  
  //set the length from the picker
  set_top() {
    if(this.wing){
      let tops = (this.wing && this.wing.babies) ? this.wing.babies.filter(b => b.position == "TOP") : [];
      let new_length = this.top_picker.get_selected_lengths()[0] || 0;
      if(tops.length == 0) {
        this.wing.babies.push({
          id: 0,
          position: "TOP",
          length: new_length,
          wing_id: this.wing_id
        });
      }
      else {
        tops[0].length = new_length;
      }
      if(new_length > 0) {
        this.wing.babies = followTop(this.wing.babies, new_length);
      }
      this.calculate_total_wing_height();
    }
  }

  //set the crown controls according to the babies objects
  set_crown(){
    this.wingForm.form.markAsDirty();
    let num_of_crown_items = this.crown_size.nativeElement.value;
    this.crown_babies_quantity_changed(num_of_crown_items);
  }

  crown_babies_quantity_changed(new_crown_quantity: number){
    if(this.wing){
      this.crown_units = new_crown_quantity;
      let new_length = this.crown_picker.get_selected_lengths()[0] || 0;
      this.crown_length = new_length;

      this.wing.babies = this.wing.babies.filter(b => !b.position.startsWith("C"));
      for(let i=0; i < new_crown_quantity; i++) {
        this.wing.babies.push({
          id: 0,
          length: new_length,
          position: "C" + (i+1),
          wing_id: this.wing_id
        })
      }
      this.calculate_total_wing_height();
    }
  }

  save(goToHatEditor: boolean = false, goToWingsList: boolean = false)
  {
    this.wingForm.form.markAllAsTouched();
    if(!this.wing?.knife_id){
      this.toastService.showError(this.translation.t('wings:editor.knife_required'));
    }
    if(this.wingForm.form.valid && this.wing?.knife_id)
    {
      this.wingForm.form.markAsPristine();
      if(this.wing){
        return this.saveWing(this.wing, goToHatEditor, goToWingsList);
      }
    }
    else {
      let form = document.getElementById('wingForm');
      if(form){
        let firstInvalidControl = form.getElementsByClassName('ng-invalid')[0];
        firstInvalidControl.classList.remove("ng-invalid");
        const yOffset = -70; 
        const y = (firstInvalidControl as HTMLElement).getBoundingClientRect().top + window.scrollY + yOffset;
        window.scrollTo({top: y, behavior: 'smooth'});
        (firstInvalidControl as HTMLElement).focus();
        firstInvalidControl.classList.add("ng-invalid");
      }
    }
    //return EMPTY;
  }

  saveWing(wing:Wing, goToHatEditor: boolean, goToWingsList: boolean)
  {
    this.btn_save?.nativeElement.classList.add("disabled");
    if(!this.chk_connect_wing_to_customers.nativeElement.checked){
      wing.customers = [];
    }
    let save_result = this.wingsService.saveWing(wing);
    save_result.subscribe({
        next:(data) => { 
          this.btn_save?.nativeElement.classList.remove("disabled");
          if(goToHatEditor){
            this.gotoHatEditor(data['message'], wing.name ,false)
          }
          else {
            // stays on the page (a new wing gets its id in the address, when the editor is a page of its own)
            const was_new = this.is_new_wing;
            this.is_new_wing = false;
            this.wing.id = data["wing_id"];
            this.unedited_wing = {...this.wing, babies: [...(this.wing && this.wing.babies ? this.wing.babies : []) ] };
            this.stayOnPageWithToast(data["message"], false, was_new && this.show_titles_buttons ? { id: data["wing_id"] } : undefined);
          }
        },
        error:(error) => { 
          this.btn_save?.nativeElement.classList.remove("disabled");  
          //console.dir(error); 
          this.toastService.showError(error.error["message"]); }
      }
    );
    //return save_result;
  }
/*
  updateWing(id: number, wing:Wing, goToHatEditor: boolean)
  {
    this.btn_save?.nativeElement.classList.add("disabled");

    this.wingsService.updateWing(wing).subscribe(
    {
      next:(data) => { 
        this.btn_save?.nativeElement.classList.remove("disabled"); 
        if(goToHatEditor){
          this.gotoHatEditor(data['message'], wing.name ,false)
        }
        else {
          this.gotoWingsList(data['message'], false); 
        }
      },
      error:(error) => { this.btn_save?.nativeElement.classList.remove("disabled"); this.gotoWingsList(error, true); }
    });
  }
*/
  ngAfterViewInit() {
    if(this.wingName){
      this.wingName.nativeElement.focus();
      this.wingName.nativeElement.select();
    }
    window.scrollTo({top: 0, behavior: 'smooth'});
  }

  async confirm_delete() {
    const response = await this.confirm_action.open_with_message({
      modalTitle: this.translation.t('wings:editor.dialogs.delete_title'),
      modalText: this.translation.t('wings:editor.dialogs.delete_text', { name: this.wing?.name }),
      btnYesIcon: faTrashAlt,
      btnYesText: this.translation.t('common:actions.delete'),
      btnYesClass: "btn-danger",
      reverseButtons: true
    });
    if(response && this.wing){
      if(this.wing){
        this.wingsService.deleteWing(this.wing.id).subscribe(
        {
          next:(data) => {
            this.gotoPreviousPage(data['message'], false);
          }
        });
      }
    }
  }

  gotoPreviousPage(textInfo: string = '', isError: boolean = false) {
    //to avoid 403, if we have a customer ID, we must have come from the customers page
    if(this.customer_id && this.customer_id > 0){
      this.navigateWithToastMessage('inventory/customer/editor?id=' + this.customer_id, textInfo, isError);
    }
    else {
      this.router.navigate(['templates/wings'], {
        state: {
          info: { 
            textInfo: textInfo, 
            isError: isError 
          }
        },
      });
    }
  }

  gotoHatEditor(textInfo: string = '', wingName: string="", isError: Boolean = false) {
    this.router.navigate(['templates/hats/editor'], {
      state: {
        info: { 
          textInfo: textInfo,
          wingName: wingName,
          isError: isError 
        }
      },
    });
  }
  
  diagram_babyClicked(baby_pos: string){
    if(this.wing){    
      let b = this.wing.babies.find((baby) => baby.position.toUpperCase() == baby_pos.toUpperCase());
      if(b) {
        this.openLengthModal(b);
      }
    }
  }

  // a baby was added, removed or resized on the diagram
  diagram_babyEdited(edit: WingBabyEdit){
    if(this.wing){
      this.wing.babies = applyBabyEdit(this.wing.babies, edit, this.wing_id);
      if(edit.position.toUpperCase() == 'TOP' && edit.action != 'remove') {
        this.wing.babies = followTop(this.wing.babies, edit.length);
      }
      // keep the crown size control in sync
      this.crown_units = this.wing.babies.filter(b => b.position.startsWith("C")).length;
      if(this.crown_size){
        this.crown_size.nativeElement.value = this.crown_units;
      }
      this.calculate_total_wing_height();
      this.wingForm.form.markAsDirty();
    }
  }

  // the wing's knife: its id for the diagram, its width for the measurements
  knifeChanged(knife: KnifeListItem){
    if(this.wing && knife){
      this.wing.knife_id = knife.id;
      this.wing.knife = knife.width_cm;
      this.wing.crown_width = knife.crown_cm ?? null;      // the crown region of the knife
      this.babies_length_clicked();
    }
  }

  // the knives' pictures in the selector: small in the list and the selection, larger beside the list under the mouse
  knifeShapes: Record<number, { d: string; viewBox: string } | null> = {};
  hoveredKnife: KnifeListItem | null = null;
  hoverPosition: { left: number; top: number } = { left: 0, top: 0 };

  /** The mouse is on a knife of the list, or left it (knife null, no event). */
  hoverKnife(knife: KnifeListItem | null, event?: MouseEvent) {
    this.hoveredKnife = knife;
    if (knife && event) {
      // beside the list, so it doesn't cover it; on the other side when there is no room
      const option = event.currentTarget as HTMLElement;
      const panel = (option.closest('.ng-dropdown-panel') as HTMLElement | null)?.getBoundingClientRect() ?? option.getBoundingClientRect();
      const row = option.getBoundingClientRect();
      const width = 240, height = 180, gap = 8;
      let left = panel.right + gap;
      if (left + width > window.innerWidth - 4) {
        left = Math.max(4, panel.left - gap - width);
      }
      const top = Math.min(Math.max(4, row.top + row.height / 2 - height / 2), Math.max(4, window.innerHeight - height - 4));
      this.hoverPosition = { left, top };
    }
  }

  knifeSearch = (term: string, knife: KnifeListItem): boolean =>
    `${knife.name} ${knife.width_cm.toFixed(2)}`.toLowerCase().includes(term.toLowerCase());

  openLengthModal(obj: WingBaby){
    if(this.wing){
      if(!obj.position.startsWith("C")){
        this.length_editor.editedObject = obj;
        this.length_editor.dialogWrapper!.modalTitle = this.translation.t('customers:calc.dialogs.edit_position', { position: (obj.position.toUpperCase().startsWith("C")) ? this.translation.t('wings:editor.crown') : obj.position });
        this.crown_units = (this.wing && this.wing.babies) ? this.wing.babies.filter((b) => b.position.startsWith("C")).length : 0;
        this.length_editor.crown_units = this.crown_units;
        this.length_editor.crown_babies_options = this.crown_babies_options;
        this.length_editor.dialogWrapper!.open();      
      }
      else {
        this.crown_editor_dialog.open();
      }
    }
  }

  length_editor_closed(){
    this.crown_units =  this.length_editor.crown_units;
    this.crown_size.nativeElement.value =  this.length_editor.crown_units;
    this.set_crown();
    this.calculate_total_wing_height();
  }

  modal_length_Changed(obj: WingBaby){
    if(this.wing){
      //for crown, don't close immediately, but update the crown length
      if(obj.position.toUpperCase().startsWith("C")) {
        this.crown_length = obj.length;
      }
      else {
        this.length_editor.dialogWrapper!.onConfirm();
      }

      //"refresh" the array, to detect the change
      this.wing.babies = this.wing.babies.map(el => Object.assign({}, el));
      if(obj.position.toUpperCase() == 'TOP' && obj.length > 0) {
        this.wing.babies = followTop(this.wing.babies, obj.length);
      }
      this.form_touched();
      this.calculate_total_wing_height();
    }
  }

  onCrownBabiesChanged(newBabies: WingBaby[]) {
    if(this.wing){
      // Update the parent's array with the new value from the child
      let no_crown = (this.wing && this.wing.babies) ? this.wing.babies.filter(b => !b.position.startsWith("C")) : [];
      this.wing.babies = [...no_crown, ...newBabies];
    }
    this.wingForm.form.markAsDirty();
  }

  form_touched() {
    //window.addEventListener('beforeunload', (e) => {  console.log(this); /*e.preventDefault();*/ e.returnValue="hello"; return false; });
  }

  scrollToFullDiagram() {
    console.log("---> scrollToFullDiagram");
    this.diagram_container.nativeElement.scrollIntoView();
  }

  // Listen for the window scroll event
  @HostListener('window:scroll', [])
  onWindowScroll(): void {
    console.log("---> onWindowScroll");
    const elementPosition = this.diagram_container.nativeElement.getBoundingClientRect().top;
   if(elementPosition < 0){
      this.wing_preview.nativeElement.classList.remove("hidden_preview");
    } else {
      this.wing_preview.nativeElement.classList.add("hidden_preview");
    }
  }

  @HostListener('window:resize', ['$event'])
  onResize($event: any) {
    /*
    console.log(window.innerWidth);
    if (window.innerWidth <= 652 ) {
      this.diagram.scale = 0.3;
      this.diagram.Rebuild();
    }
    else {
      this.diagram.scale = 1;
      this.diagram.pan.y = 0;
      this.diagram.Rebuild();
    }*/
  }

  /** The wing as it is now is where undo ends: the history starts here. */
  private startHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.currentSnapshot = JSON.stringify(this.wing);
    this.loadedSnapshot = this.currentSnapshot;
    this.lastChangeAt = 0;
  }

  ngDoCheck(): void {
    this.recordChange();
  }

  /** Notices that the wing changed (by whatever control) and keeps the state before it for undo. */
  private recordChange() {
    if(!this.wing){
      return;
    }
    const now = JSON.stringify(this.wing);
    if(this.currentSnapshot === null){
      this.currentSnapshot = now;
      this.loadedSnapshot = now;
      return;
    }
    if(now === this.currentSnapshot){
      return;
    }
    const at = Date.now();
    if(at - this.lastChangeAt > 500 || this.undoStack.length == 0){
      this.undoStack.push(this.currentSnapshot);
      if(this.undoStack.length > 100){
        this.undoStack.shift();
      }
    }
    this.lastChangeAt = at;
    this.currentSnapshot = now;
    this.redoStack = [];
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo() {
    this.recordChange();
    const previous = this.undoStack.pop();
    if(previous !== undefined && this.currentSnapshot !== null){
      this.redoStack.push(this.currentSnapshot);
      this.restore(previous);
    }
  }

  redo() {
    this.recordChange();
    const next = this.redoStack.pop();
    if(next !== undefined && this.currentSnapshot !== null){
      this.undoStack.push(this.currentSnapshot);
      this.restore(next);
    }
  }

  private restore(snapshot: string) {
    this.wing = JSON.parse(snapshot);
    this.currentSnapshot = snapshot;
    this.lastChangeAt = 0;
    this.crown_units = this.wing.babies.filter(b => b.position.startsWith("C")).length;
    if(this.crown_size){
      this.crown_size.nativeElement.value = this.crown_units;
    }
    this.calculate_total_wing_height();
    this.updateKnifeOptions();
    if(snapshot === this.loadedSnapshot){
      this.wingForm.form.markAsPristine();
    }
    else {
      this.wingForm.form.markAsDirty();
    }
  }

  /** Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes (the text fields keep their own undo). */
  @HostListener('window:keydown', ['$event'])
  onKeyDown(e: KeyboardEvent) {
    if(!(e.ctrlKey || e.metaKey) || e.altKey){
      return;
    }
    const key = e.key.toLowerCase();
    if(key !== 'z' && key !== 'y'){
      return;
    }
    const target = e.target as HTMLElement;
    const inputType = (target as HTMLInputElement)?.type;
    const typing = target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT' || target?.isContentEditable
      || (target?.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(inputType));
    if(typing || document.querySelector('.modal.show')){
      return;
    }
    e.preventDefault();
    if(key === 'y' || e.shiftKey){
      this.redo();
    }
    else {
      this.undo();
    }
  }

  /** Whether the printout and the PDF have the thick outline around the diagram. */
  thickOutline: boolean = false;   // no material is chosen here

  /**
   * The pages of the wing's diagram in real size, as it is on the screen now (saved or not), with the wing's name and its
   * knife's name and width at the top of each page. Empty (and the user is told) when the diagram cannot be drawn.
   */
  private async diagram_pages(): Promise<HTMLCanvasElement[]> {
    if (this.diagram && await this.diagram.whenReady()) {
      const printed = this.diagram.renderForPrint({ widthMm: DIAGRAM_PAGE.widthMm, heightMm: DIAGRAM_PAGE.heightMm - DIAGRAM_PAGE.captionMm }, this.thickOutline);
      if (printed) {
        const knife = this.allKnives.find(k => k.id == this.wing?.knife_id);
        const title = this.translation.t('wings:editor.print_caption', {
          name: this.wing?.name || '',
          knife: knife?.name ?? '',
          width: knife?.width_cm ?? this.wing?.knife ?? ''
        });
        return composeDiagramPages(printed, { title, rtl: this.translation.dir === 'rtl' });
      }
    }
    this.toastService.showError(this.translation.t('customers:order_editor.diagram_failed'));
    return [];
  }

  async print_wing() {
    const pages = await this.diagram_pages();
    if (pages.length) {
      printWingPages(pages);
    }
  }

  async export_pdf() {
    const pages = await this.diagram_pages();
    if (pages.length) {
      // characters that cannot be in a file name are replaced
      const name = (this.wing?.name || 'wing').replace(/[\\/:*?"<>|]+/g, '_');
      wingPdf(pages).save(`wing_${name}.pdf`);
    }
  }

  /** Back to a plain rectangle: no tilt, or no opening (and the crown and the sides straight). */
  resetTopShape(field: 'top_tilt' | 'top_opening' | 'crown_tilt' | 'left_tilt' | 'right_tilt') {
    this.wing![field] = 0;
    this.wingForm.form.markAsDirty();
  }
}


