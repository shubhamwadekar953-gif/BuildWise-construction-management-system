import type { AnyModel } from '../models/base';
import type { Actor } from './index';

export interface Transition {
  name: string;
  label: string;
  from: string[];
  to: string;
  /** Permission action required on the resource. */
  permission: 'create' | 'update' | 'approve';
  /** Require an explanation (rejections, cancellations...). */
  noteRequired?: boolean;
  /** Alerts everyone holding the approve permission. */
  requestsApproval?: boolean;
  /** Blocks people from approving their own submission. */
  separationOfDuties?: boolean;
}

export interface ResourceDefinition {
  /** URL segment and audit key. */
  key: string;
  label: string;
  /** Permission subject; defaults to `key`. */
  permission?: string;
  model: AnyModel;
  codePrefix?: string;
  /** Field shown as the record's name. */
  titleField: string;
  search: string[];
  dateField?: string;
  defaultSort?: string;
  populate?: string[];
  /** Fields clients can never write. */
  readOnly?: string[];
  /** Fields visible/writable only with an extra permission. */
  protectedFields?: { fields: string[]; permission: string }[];
  /** Never returned, filtered or sorted on (password hashes, reset tokens). */
  secretFields?: string[];
  /** Numeric field summed in /stats. */
  sumField?: string;
  methods?: ('create' | 'update' | 'delete')[];
  transitions?: Transition[];
  /** Workflow states in which the record can still be edited. */
  editableIn?: string[];
  deletableIn?: string[];
  /** Row filter for client logins. Resources without one are closed to them. */
  clientFilter?: (actor: Actor) => Record<string, unknown>;
  /** Fields hidden from client logins. */
  clientHidden?: string[];
  /** Callers without this permission only see records they created. */
  ownOnlyUnless?: string;
  beforeCreate?: (data: any, actor: Actor) => Promise<void>;
  beforeSave?: (doc: any, actor: Actor, isNew: boolean) => Promise<void>;
  afterSave?: (doc: any, actor: Actor, isNew: boolean) => Promise<void>;
  beforeDelete?: (doc: any, actor: Actor) => Promise<void>;
  beforeTransition?: (doc: any, t: Transition, actor: Actor, body: any) => Promise<void>;
  afterTransition?: (doc: any, t: Transition, actor: Actor, body: any) => Promise<void>;
}
