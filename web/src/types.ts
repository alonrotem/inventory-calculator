import { HttpContext, HttpHeaders, HttpParams } from "@angular/common/http";
import { EventEmitter } from "@angular/core";
import { DialogClosingReason, ModalDialogComponent } from "./app/components/common/modal-dialog/modal-dialog.component";
import { NumberValueAccessor } from "@angular/forms";

export interface Options {
    headers?: HttpHeaders | {
        [header: string]: string | string[];
    };
    observe?: 'body';
    context?: HttpContext;
    params?: HttpParams | {
        [param: string]: string | number | boolean | ReadonlyArray<string | number | boolean>;
    };
    reportProgress?: boolean;
    responseType?: 'json';
    withCredentials?: boolean;
    transferCache?: {
        includeHeaders?: string[];
    } | boolean;
}

/** The options of a GET: its params can have values that are not set (undefined), which are not sent (e.g. no sorting or filtering of a list). */
export interface GetOptions extends Omit<Options, 'params'> {
    params?: HttpParams | {
        [param: string]: string | number | boolean | undefined | ReadonlyArray<string | number | boolean>;
    };
}

export interface RawMaterialListItem {
    id: number;
    name: string;
    color: string;
    total_quantity: number;
    total_remaining: number;
    last_purchase_quantity_units: string;
    last_purchase: Date | null; //null if no purchases yet
    last_update_by: string;
}

export interface RawMaterials {
    data: RawMaterialListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
        total_babies: number;
    };
}

export interface Babies {
    data: Baby[];
    meta: { 
        page: number;
        total_records: number;
        sum_quantity: number;
        total_pages: number;
    };
}

export interface RawMaterial {
    id: number;
    name: string;
    //purchased_at: Date;
    //purchase_quantity: number;
    //remaining_quantity: number; 
    //quantity_units: string; 
    //units_per_kg: number; 
    //vendor_name: string; 
    //origin_country: string; 
    //price: number; 
    //currency: string; 
    //notes: string;
    color: string;
    is_usable_for_h_material: boolean;
    created_at: Date; 
    updated_at: Date; 
    created_by: number; 
    updated_by: number;
    allow_shortening_babies_in_pairs: boolean;
    thick_outline_in_print?: boolean;   // the wing diagram of an order of this material is printed with a thick outline by default
    customer_banks: RawMaterialCustomerBank[];
    purchases: RawMaterialPurchase[];
}

export interface RawMaterialPurchase {
    id: number;
    raw_material_id: number;
    purchased_at: Date;
    purchase_quantity: number;
    remaining_quantity: number;
    quantity_units: string;
    units_per_kg: number;
    vendor_name: string;
    origin_country: string;
    price: number;
    currency: string;
    notes: string;
    hats_count?: number;      // the ordered hats made from this purchase (not counting cancelled orders); read-only, from the server
}

// An order made from a purchase (through the allocations of its banks)
export interface PurchaseOrder {
    purchase_id: number;
    order_id: number;
    hat_id_with_customer: string;
    customer_name: string;
    num_of_hats: number;
    wing_quantity: number;
    order_status: Status;
    status_date: Date;
    from_wall: boolean;
    from_crown: boolean;
    from_hl: boolean;
    from_hr: boolean;
}

// Where the material of a segment of the hat of an order comes from: allocation - bank - purchase - material
export interface OrderMaterialSource {
    segment: 'wall' | 'crown' | 'hl' | 'hr';
    allocation_id: number;               // 0: no allocation (tentative, or no allocation picked)
    allocation_deleted: boolean;         // the allocation does not exist anymore (the ids come from the material ledger)
    bank_id: number | null;
    purchase_id: number | null;
    vendor_name: string | null;
    purchased_at: Date | null;
    material_id: number | null;
    material_name: string | null;
    material_color: string | null;
}

export interface RawMaterialBasicDetails {
    id: number;
    name: string;
    color: string;
    allow_shortening_babies_in_pairs: boolean;
    is_usable_for_h_material: boolean;
    has_banks_for_current_customer: boolean; // this is an optional field, when querying raw material names per specific customer
}

export interface RawMaterialCustomerBank {
    id: number;
    name: string;
    business_name: string;
    raw_material_purchase_id: number;
    customer_id: number;
    quantity: number;
    remaining_quantity: number;
    quantity_units: string;
    quantity_in_kg: number;
    bank_in_use: boolean;
}

export interface CustomerBanksBabies {
	id: number;
    customer_bank_id: number;
	quantity: number;
    remaining_quantity: number;
}

export interface Baby {
    id: number;
    raw_material_parent_id: number;
    raw_material: string;
    length: number;
    quantity: number;
    quantity_in_pending_orders: number;
    created_at: Date;
    updated_at: Date;
    created_by: number;
    updated_by: number;
}

export interface WingsListItem {
    id: number;
    knife_id: number | null;        // the wing's knife (knives table); the old `knife` width is not used any more
    knife_name: string | null;
    knife_width: number | null;     // cm
    name: string;
    Left: number;
    Top: number;
    Right: number;
    Crown: number;
    crown_longest: number | null;   // the length of the longest crown baby
    top_length: number | null;      // the length of the top baby
    net_height: number;             // the longest crown baby + the knife width + the L1 baby (cm), before the knife's L1 offset
    is_customer_wing: boolean;
    customer_id: number;
    customer_name: string;
    customer_code: string | null;   // the code(s) of the customer(s) the wing is assigned to
}

export interface WingsList {
    data: WingsListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    }
}

export interface Wing {
    id: number;
    name: string;
    knife: number;              // the knife's width in cm
    knife_id?: number | null;   // the picked knife (knives table)
    allow_shortening_babies_in_pairs: boolean;
    crown_width: number | null;   // the length of the crown region of the wing's knife, in cm (from the server, not editable)
    split_l1: number;
    top_tilt?: number;          // degrees the top baby leans to the right (negative: left); 0 (or none): straight
    top_opening?: number;       // cm: the width of the top baby at its far end (a trapezoid); 0 (or none): a rectangle
    crown_tilt?: number;        // degrees the right edge of the crown is taken up (negative: down), up to 20; 0 (or none): straight
    left_tilt?: number;         // degrees the lefts lean to the right (negative: left), L1 kept put; 0 (or none): straight
    right_tilt?: number;        // the same for the rights, the crown kept put
    babies: WingBaby[];
    customers: BasicCustomerInfo[];
}

export interface WingBaby{
    id: number;
    wing_id: number;
    length: number;
    position: string;
}
/*
export interface HatListItem {
    id: number;
    name: string;
    total_wings: number;
    hat_material: string;
    crown_material: string;
}

export interface HatsList {
    data: HatListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    }
}

export interface Hat {
    id: number;
    name: string;
    hat_material: string;
    crown_material: string;
    photo: string;
    wings: HatWing[];
}

export interface HatBasicInfo {
    // the hat
    hat_id: number;
    hat_name: string;
    hat_material: string; 
    crown_material: string;
    photo: string;
    // the wing
    wing_id: number; 
    wing_name: string;
    wing_quantity:number;
}
*/

/**
 * What a list page asks the server for: a page of the list, optionally sorted and filtered (by the server, before paging).
 * Only the columns that the server allows for that list can be used (see server/services/list-query.js).
 */
export interface ListParams {
    [key:string]: string | number | boolean | undefined | ReadonlyArray<string | number | boolean>;
    page: number;
    perPage: number;
    sort_column?: string;
    sort_direction?: 'asc' | 'desc';       // ascending when left out
    filter_column?: string;                // the column the filter is about; all columns when left out
    filter_expression?: string;            // text: contained in the column; number columns: a number, or >5, <=10 ...
    online_only?: boolean;                 // users list: only the users who are online now
}

export interface Country {
    code: string;
    name: string;
    order: number;
}

export interface Currency {
    code: string;
    name: string;
    symbol: string;
    order: number;
}


export interface ModalDialog {
    dialogWrapper: ModalDialogComponent | null;
    editedObject: any | null;
    onOpen(): any;
    beforeClose(reason: DialogClosingReason): Boolean;
    close: EventEmitter<any>;
}

export interface Stats {
    raw_material_records: number,
    //total_baby_records: number,
    //total_babies: number,
    total_wings: number,
    num_of_orders: number,
    total_hats: number,
    cur_raw_material_quantity_kg: number,
    cur_raw_material_remaining_kg: number,
    cur_raw_material_quantity_units: number,
    cur_raw_material_remaining_units: number
}

export interface QuantityHistoryRecord {
    id: number,
    date: Date,
    transaction_quantity: number,
    transaction_type: TransactionType,
    cumulative_amount: number
}

export class Point {
    x:number;
    y:number;
    constructor(x:number, y:number) {
      this.x = x;
      this.y = y;
    }
  }

  export interface Knife {
    id: number;
    name: string;
    width_cm: number;       // from L1 to the Crown
    allow_for_demo_customers?: boolean | number;   // demo customers can pick this knife (the server answers 0/1)
    calculate_wings_by_crown?: boolean | number;   // the number of wings per hat is calculated from the diameter and the crown width (0/1)
    data: {
        size_cm: {
            width: number;
            height: number;
        }
        nodes: {
            id: number;
            p: Point;
            hIn: Point | null;
            hOut: Point | null;
            smooth: boolean;
        } [];
        regions: {
            l1: {
                from: number;
                to: number;
            };

            lefts: {
                from: number;
                to: number;
            };

            top: {
                from: number;
                to: number;
            };

            rights: {
                from: number;
                to: number;
            };
            crown: {
                from: number;
                to: number;
            };
        }
    }
  }

  export interface KnifeListItem {
    id: number;
    name: string;
    width_cm: number;
    crown_cm?: number | null;   // the length of its crown region, in cm (the crown width of the wings made with it)
    allow_for_demo_customers?: boolean | number;
    calculate_wings_by_crown?: boolean | number;
    data?: Knife['data'];     // only when requested (with_shape)
  }

  export interface KnivesList {
    data: KnifeListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    };
}

/** Address of a customer, a user or an account request. country is a code from the countries table. */
export interface AddressFields {
    address?: string;       // street address
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
}

  export interface Customer extends AddressFields {
    expecting_customer_info_from_user?: boolean;   // its user was asked to fill in its details, and has not yet
    id: number;
    name: string;
    business_name: string;
    email: string; 
    phone: string; 
    tax_id: string;
    customer_code: string;
    created_at: Date;
    updated_at: Date;
    created_by: number;
    updated_by: number;
    order_seq_number: number;
    allow_calculation_advisor?: boolean;
    is_demo_customer: boolean;

    default_mayler_width: number | null;
    default_num_of_wings_per_hat: number | null;
    is_disabled: boolean;
    disabled_customer_message?: string | null;   // shown to the customer's users when they sign in, while it is disabled

    banks: Customer_Bank[];
    banks_baby_allocations: Customer_Bank_Baby_Allocation[];
    babies: Allocation_Baby[];
    knives: nameIdPair[];
}

export interface CustomerListItem {
    id: number;
    name: string;
    business_name: string;
    customer_code?: string | null;
    email: string; 
    phone: string; 
    tax_id: string;
    created_at: Date;
    updated_at: Date;
    created_by: number;
    updated_by: number;
    bank_count: number;
    allocation_count: number;
    is_demo_customer: boolean;
    is_disabled: boolean;
}

export interface Customer_Bank {
    raw_material_name: string; 
    raw_material_color: string;
    raw_material_quantity_units: string;
    allow_shortening_babies_in_pairs: boolean;
    is_material_usable_for_h_material: boolean;
    pre_save_id: number;
    id: number; 
    customer_id: number;
    raw_material_id: number;
    quantity: number;
    remaining_quantity: number;
    raw_material_purchase_id: number;
}

export enum Bank_Allocation_Type {
    babies = "babies",
    tails = "tails"
}

export interface Customer_Bank_Baby_Allocation {
    pre_save_id: number;
    id: number; 
    customer_bank_id: number; 
    quantity: number; 
    remaining_quantity: number;
    allocation_type: Bank_Allocation_Type;

    // For allocations of type "tails" only
    tails_in_orders: number;

    /** The baby cutting reports made since the last save: they are saved together with the customer (the server clears them). */
    cutting_reports?: CuttingReport[];
}

/** A baby cutting report (see the allocation_report table): the employee is an existing one (employee_id) or a name that is added. */
export interface CuttingReport {
    employee_id: number;
    employee_name: string;
    start_date: string | null;
    end_date: string | null;
    babies_cut: number;
    allocation_quantity: number;
    remaining_quantity: number;
    /** The quota sent for work this report is about, and the tails the worker still has of it. */
    work_quota_id?: number | null;
    worker_remaining_quantity?: number | null;
}

/** A place quotas are sent to for work. */
export interface WorkLocation {
    id: number;
    name: string;
}

/** A quota (tails) of an allocation that was sent for work. */
export interface WorkQuota {
    id: number;
    location_id: number;
    location_name: string;
    tails_sent: number;
    sent_date: string;
}

/** A row of the list of the baby cutting reports of an allocation. */
export interface CuttingReportRow {
    id: number;
    employee_name: string;
    babies_cut: number;
    start_date: string | null;
    end_date: string | null;
}

export interface Employee {
    id: number;
    name: string;
}

export interface Allocation_Baby {
    id: number;
    allocation_id: number;
    length: number;
    quantity: number;
    quantity_in_pending_orders: number;
    
    /*
    id: number;
    customer_bank_id: number;
    length: number;
    quantity: number;
    created_at: Date;
    updated_at: Date;
    created_by: number;
    updated_by: number;
    customer_id: number;
    material_name: string;
    customer_name: string;
    */
}

export interface Customers {
    data: CustomerListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    };
}

export enum TransactionType {
    purchase_created = "purchase_created",
    purchase_topped_up = "purchase_topped_up",
    purchase_reduced = "purchase_reduced",
    purchase_deleted = "purchase_deleted",
    bank_created = "bank_created",
    bank_topped_up = "bank_topped_up",
    bank_reduced = "bank_reduced",
    bank_deleted = "bank_deleted",
    allocation_created = "allocation_created",
    allocation_topped_up = "allocation_topped_up",
    allocation_reduced = "allocation_reduced",
    allocation_deleted = "allocation_deleted",
    babies_to_order = "babies_to_order",
    babies_from_order = "babies_from_order",
    tails_to_order = "tails_to_order",
    tails_from_order = "tails_from_order"
}

// The material ledger (transaction_history): every record is one movement of material, from a source to a destination.
// 'external' is outside of the system (bought, removed); 'hat_order' is an order (babies and tails go to it).
export type LedgerPlace = 'external' | 'purchase' | 'bank' | 'allocation' | 'hat_order';
export type FlowKind = 'raw_material' | 'purchase' | 'bank' | 'allocation';

// A movement, as seen from the entity whose history is opened (direction: 'in' / 'out')
export interface HistoryReportRecord {
    id: number;
    date: Date;
    added_by: number;
    added_by_name: string;

    transaction_type: TransactionType;
    transaction_quantity: number;       // always positive
    quantity_units: 'kg' | 'units' | 'babies' | 'tails' | null;
    balance_after: number | null;       // what is left in the destination after the movement
    detail: { wing_id?: number | null, babies?: { length: number, count: number }[], side?: string } | null;
    note: string | null;
    reverses_id: number | null;

    from_type: LedgerPlace;
    from_id: number | null;
    to_type: LedgerPlace;
    to_id: number | null;
    direction: 'in' | 'out';
    other_type: LedgerPlace;            // who is on the other side of the movement
    other_id: number | null;

    raw_material_id: number;
    purchase_id: number | null;
    customer_id: number;
    customer_bank_id: number;
    allocation_id: number;
    customer_hat_id: number | null;
    raw_material_name: string;
    customer_name: string;
    allocation_type: Bank_Allocation_Type;
}

export interface nameIdPair {
    name: string;
    id: number;
}

//customerHat contains the details of the hat specs the customer ordered
//it holds an array of single hats by those specs, 
//each single hat can have a different kippa, designated customer name and number of wings
export interface CustomerHat {
    id: number;
	hat_material_id: number | null;
	crown_material_id: number| null;
	tails_material_id_r: number | null;
    tails_material_id_l: number | null;
    wing_quantity: number;
    //adjusted_wings_per_hat: string;
    customer_id: number;
    shorten_top_by: number;
    shorten_crown_by: number;
    wing: Wing;
    original_wing_name: string;
    wall_allocation_id: number;
    crown_allocation_id: number;
    tails_allocation_id_r: number | null;
    tails_allocation_id_l: number | null;

    crown_visible: number;
    crown_length: number;

    //kippa_size: number;
    mayler_width: number;
    hl_width: number;
    hr_width: number;
    white_hair: boolean;
    white_hair_notes: string;
    hair_extensions?: HairExtensions | null;
    order_date: Date | null;
    isurgent: boolean;
    order_notes: string;

    single_hat_orders: Order[];

    save_wing_for_customer: boolean;
    save_wing_name_for_customer: string;
}

//this is a single hat in the CustomerHat specs
export interface Order {
    id: number;
    customer_order_seq_number: number;
    wing_quantity: number;
    kippa_size: number;
    diameter_inches: number;
    ordering_customer_name: string;
    num_of_hats: number; //defaults to 1, this represents an order of a single hat
    status: OrderStatus;
    is_tentative?: boolean;   // not covered by the allocations (the babies of the wall and the crown, and the tails): sent as tentative
    babies_covered?: boolean; // the wall and crown allocations cover it: takes its babies from them (even when it is tentative because of the tails)
}

//these details are fetched per hat for the work order screen

export interface OrderDetails {
    pending_segments?: ('wall' | 'crown')[];   // of a tentative order: the parts whose allocation is not picked yet
    can_pick_allocations?: boolean;
    id: number;
    hat_id_with_customer: string;
    wing_name: string;
    create_date: Date | null;
    last_update_date: Date | null;
    last_status: string;    
    //order_status: Status;
    isurgent: boolean;
    customer_name: string;
    wall_material: string;
    wall_material_color: string;
    kippa_size: number;
    diameter_inches: number;
    wing_quantity: number;
    crown_material: string;
    crown_material_color: string;
    thick_outline_in_print?: boolean | number;   // the wall or the crown material has it
    wall_allocation_id: number;
    crown_allocation_id: number;
    tails_allocation_id_l: number;
    tails_allocation_id_r: number;
    crown_visible: number;
    crown_length: number;
    total_height?: number | null;     // the knife width + L1 + the longest crown baby
    crown_longest?: number | null;    // the longest crown baby
    top_length?: number | null;       // the top baby
    knife: number;
    white_hair_notes: string;
    white_hair: boolean;
    h_material_l: string;
    h_material_color_l: string;
    h_materiall_r: string;
    h_material_color_r: string;
    shorten_top_by: number;
    shorten_crown_by: number;
    tails_overdraft_l: number;
    tails_overdraft_r: number;
    mayler_width: number;
    hl_width: number;
    hr_width: number;
    order_notes: string;
    babies: WingBaby[];
    knife_id: number | null;        // the wing's knife (drawn by the wing diagram)
    knife_name: string | null;
    knife_width_cm: number | null;
    split_l1: number;
    top_tilt: number;
    top_opening: number;
    crown_tilt?: number;
    left_tilt?: number;
    right_tilt?: number;
    wing_id?: number;
    customer_id?: number;
    num_of_hats?: number;
    hat_material_id?: number;
    crown_material_id?: number;
    tails_material_id_l?: number | null;
    tails_material_id_r?: number | null;
    missing_babies?: MissingBabies[];  // babies the order needs and its allocations did not have when it was edited
    babies_reserved?: boolean;         // false: a tentative order, which takes no babies from the allocations
    can_edit?: boolean;                // new or tentative, and the user may place orders for the customer
    hair_extensions?: HairExtensions | null;
}

/** Babies of one length which are missing for an order. */
export interface MissingBabies {
    segment: 'wall' | 'crown';
    length: number;
    count: number;
    positions: string[];      // the wing positions of this length, the changed ones first
    still_missing?: number;   // not in the allocation even now
}

/** The part(s) of a tentative order an allocation is picked for. */
export type PickSegments = 'wall' | 'crown' | 'both';

/** A babies allocation which can be picked for a tentative order: what it has, and what the order needs, of each length. */
export interface AllocationOption {
    id: number;
    chosen: boolean;          // chosen when the order was placed (its babies were not taken)
    sufficient: boolean;
    babies: { length: number; quantity: number; required: number }[];
}

export interface AllocationOptionBank {
    id: number;
    purchase_id: number;
    allocations: AllocationOption[];
}

/** A tails allocation of the customer, which can be picked for the tails overdraft of a tentative order. */
export interface TailsOptionAllocation {
    id: number;
    remaining_quantity: number;
}

export interface TailsOptionBank {
    id: number;
    purchase_id: number;
    allocations: TailsOptionAllocation[];
}

/** The material of tails allocations, with its banks. */
export interface TailsOptionMaterial {
    id: number;
    name: string;
    color: string;
    banks: TailsOptionBank[];
}

/** A side (L or R) of a tentative order which has a tails overdraft and needs an allocation (material_id > 0: its material is picked already). */
export interface TailsOptionSide {
    side: 'l' | 'r';
    overdraft: number;
    material_id: number;
}

export interface TailsOptions {
    sides: TailsOptionSide[];
    materials: TailsOptionMaterial[];
}

/** Hair extensions: `length` cm added to the right edge of the L babies in `positions` (the ones next to the top baby first, e.g. L9, L8). */
export interface HairExtensions {
    length: number;
    positions: string[];
}

/** What can be changed in an order which is still new or tentative. */
export interface OrderUpdate {
    wing: Wing;
    wing_quantity: number;
    kippa_size: number;
    diameter_inches: number;
    shorten_top_by: number;
    shorten_crown_by: number;
    mayler_width: number;
    hr_width: number;
    hl_width: number;
    crown_visible: number;
    crown_length: number;
    white_hair: boolean;
    white_hair_notes: string;
    hair_extensions: HairExtensions | null;
}

// in the order of the orders list
export enum Status {
	new = 'new',
    tentative = 'tentative',
    inline = 'inline',
    shipped = 'shipped',
    onhold = 'onhold',
    ready = 'ready',
    completed = 'completed',
    cancelled = 'cancelled'
}

// the statuses an order can be changed to, from each status (the server has the same: STATUS_TRANSITIONS in orders.js)
export const STATUS_TRANSITIONS: Record<Status, Status[]> = {
    [Status.new]: [Status.inline, Status.onhold, Status.cancelled],
    [Status.tentative]: [Status.inline, Status.onhold, Status.cancelled],
    [Status.onhold]: [Status.inline, Status.cancelled],
    [Status.inline]: [Status.ready, Status.cancelled],
    [Status.ready]: [Status.shipped],
    [Status.shipped]: [Status.completed],
    [Status.completed]: [],
    [Status.cancelled]: []
};

// a record of the status history of an order (the latest first)
export interface OrderStatusHistoryRecord {
    id: number;
    date: Date;
    order_status: Status;
    notes: string | null;
    updated_by: number;
    updated_by_name: string | null;
}

export interface OrderStatus {
    id: number;
    date: Date;
    notes: string;
    order_status: Status;
}

//this is for the list of ordered hats
export interface OrderListItem {
    order_id: number;
    customer_hat_id: number;
    hat_id_with_customer: string;
    order_status: Status;
    isurgent: boolean;
    customer_name: string;
    ordering_customer: string;
    wall: string,
    kippa_size: number;
    diameter_inches: number;
    wing_quantity: number;
    adjusted_wings_per_hat: string;
    crown: string,
    crown_visible: number;
    crown_length: number;
    total_height?: number | null;     // the knife width + L1 + the longest crown baby
    crown_longest?: number | null;    // the longest crown baby
    top_length?: number | null;       // the top baby
    knife: number;
    knife_name: string;     // the name of the wing's knife (its size when it has no knife)
    white_hair_notes: string;
    white_hair: boolean;
    tails_r: string;
    tails_l: string;
    tails_overdraft_r: number;
    tails_overdraft_l: number;
    tails_allocation_id_r: number;
    tails_allocation_id_l: number;
    date: Date;
    order_notes: string;
}

export interface OrdersList {
    data: OrderListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    };
}

//this is used to receive information of all wings and babies in the sytesm
//for calculations and suggestions to the user
//properties are shortened by name to reduce traffic
export interface ShortWingsInfo {
    w_id: number;       //wing id
    w_n: string;        //wing name
    b_id: number;       //baby id
    p: string;          //baby position
    l: number;          //baby length
    a_c: boolean;       //angled crown
    splt_l1: number;    //split L1 baby to 1-4 parts
    cr_wdt: number | null;     //crown width (the crown region of the wing's knife)
    t_tilt: number;     //top tilt, degrees
    t_open: number;     //top opening, cm: the width at the far end of the top
    c_tilt?: number;    //crown tilt, degrees (none: 0)
    l_tilt?: number;    //tilt of the lefts, degrees (none: 0)
    r_tilt?: number;    //tilt of the rights, degrees (none: 0)
    k_id?: number | null; //knife id (none: the default knife)
}

export interface OrderAdvisorHatsSuggestion {
    wing_id: number;
    wing_name: string;
    num_of_wings_per_hat: number;
    max_num_of_hats: number;
    alternatives: OrderAdvisorHatsSuggestionAlternative[];
}

export interface OrderAdvisorHatsSuggestionAlternative {
    shorten_top: number;
    shorten_crown: number;
    max_num_of_hats: number;
    descriptive_string: string;
}

export interface OrderAdvisorWingOverall {
    wing_suggestions: OrderAdvisorHatsSuggestion[];
    max_num_of_hats: number;
    max_hat_wing_name: string;
    max_hat_wing_id: number;
    wall_allocation_id: number;
    crown_allocation_id: number;
}

export interface LogfileListItem {
    filename: string;
    size: number;
    date: Date;
}

export interface SignInData {
    username_or_email: string; 
    password: string; 
    remember: boolean;
    origin_geolocation: string; //lattitude,longitude
    origin_city: string;
	origin_country: string;
    origin_os: string;
    origin_browser: string;
}

export interface RefreshResponse {
  access_token: string;
}
/*
export interface SignInUserInfo {
        hello: string;
        roles: [];
        userId: number;
        username: string;
}
*/

/** A message left by an administrator for the users of a disabled customer, shown when they sign in. */
export interface DisabledCustomerMessage {
    customer_name: string;
    message: string;
}

export interface SignInResponse {
    access_token: string;
    userInfo: BasicUserInfoStatus;
    disabled_customer_messages?: DisabledCustomerMessage[];
}

export interface UserListItem {
  id: number;
  firstname: string;
  lastname: string;
  username: string;
  email: string;
  photo_url: string;
  role: string;
  status: string;
  registered_at: Date;
  is_demo_customer: boolean;
  is_online: boolean;
}

export interface UsersList {
    data: UserListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    };
}

export interface BasicCustomerInfo {
    name: string;
    id: number;
    is_demo_customer: boolean;
}

export interface BasicUserInfoStatus {
  id: number;
  firstname: string;
  lastname: string;
  username: string;
  email: string;
  photo_url: string;
  roles: nameIdPair[];
  customers: BasicCustomerInfo[];
  area_permissions: UserAreaPermissions[];
  is_demo_customer: boolean;
  demo_customer_id: number;
}

//those are enforced on the server too, but returned to the client for better UX
export interface UserAreaPermissions {
    area: string;
    permissions: string;
}

export interface UserProfile extends BasicUserInfoStatus, AddressFields {
    pending_new_email: string;
    phone: string;
    registered_on: Date;
}

export interface UserDetails extends UserProfile {
    is_verified: boolean;
    is_disabled: boolean;
}

export interface UpdateProfile extends AddressFields {
  id: number;
  username?: string;
  firstname: string;
  lastname: string;
  email: string;
  phone: string;
  password: string;
  new_password: string;
  photo_url: string;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude?: number | null;
  altitudeAccuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
}

export interface LoginLogRecord {
    id: number;
    user_id: number;
    action: 'login' | 'logout';
    created_at: Date;
    ip_address: string | null;
    geolocation: string | null;   //lattitude,longitude
    city: string | null;
    country: string | null;
    initiated_by: number | null;
    initiated_by_name: string | null;
    forced: boolean | number;     // a logout which was not a click on log out: done from the sessions list or by a password reset
}

export interface LoginInfo {
    id: number;
    logged_in_at: Date,
    origin_geolocation: string; //lattitude,longitude
    origin_city: string;
	origin_country: string;
    origin_os: string;
    origin_browser: string;
    origin_ip_address: string;
    is_current_login: boolean;
}

//for a user without an account to send a request
export interface AccountRequestInfo extends AddressFields {
  firstname: string;
  lastname: string;
  email: string;
  phone: string;
  details: string;
  address: string;        // street address, required in the request form
  business_name: string;    
}

// to show in the list of account requests
export interface AccountRequestListItem {
  id: number;
  firstname: string;
  lastname: string;
  email: string;
  request_date: Date;
  request_status: string;
}

//the actual list of account requests
export interface AccountsRequestList {
    data: AccountRequestListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
        total_babies: number;
    };
}

//get all the details of the request and created user
export interface AccountRequestDetails extends AccountRequestInfo {
    id: number;
    request_date: Date;
    last_update: Date;
    approved_account_user_id: number;
    approver_user_id: number;
    request_status: string;
    user_firstname: string;
    user_lastname: string;
    user_photo_url: string;
    approver_firstname: string;
    approver_lastnme: string;
    approver_photo_url: string;
    role: nameIdPair;
    customers: BasicCustomerInfo[];
    create_new_customer: boolean;
    request_customer_info?: boolean;       // ask the user for the new customer's details at login
    is_demo_customer: boolean;
}

/** The details a customer's user can be asked to fill in. */
export interface PendingCustomerInfo extends AddressFields {
    id: number;
    name: string;
    business_name: string | null;
    tax_id: string | null;
    email: string | null;
    phone: string | null;
}

export enum AccountInviteStatus {
	sent = 'sent',
    verified = 'verified',
    cancelled = 'cancelled'
}

export interface AccountInviteListItem {
    id: number;
    firstname: string;
    lastname: string;
    email: string;
    invite_status: AccountInviteStatus;
    sent_date: Date;
	last_update: Date;
    role: nameIdPair | null;
    is_demo_customer: boolean;
}

export interface AccountInviteDetails extends AccountInviteListItem {
    create_new_customer: boolean;
    request_customer_info?: boolean;       // ask the user for the new customer's details at login
    customers: BasicCustomerInfo[];
    inviter_firstname: string;
    inviter_lastnme: string;
    inviter_user_id: number;
    inviter_photo_url: string;
    user_firstname: string;
    user_lastname: string;
    user_photo_url: string;
    created_account_user_id: number;
}

export interface AccountInviteList {
    data: AccountInviteListItem[];
    meta: { 
        page: number;
        total_records: number;
        total_pages: number;
    };
}
