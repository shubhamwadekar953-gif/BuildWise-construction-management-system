import type { ResourceDefinition } from '../interfaces/resource';
import { Equipment, Maintenance, Material, PurchaseOrder, StockItem, StockMovement, Supplier } from '../models';
import { applyMovement } from '../services/inventory.service';
import { idOf } from '../utils/helpers';
import { approvalFlow, EDITABLE } from './workflows';

export const supplyResources: ResourceDefinition[] = [
  { key: 'materials', label: 'Material', model: Material, codePrefix: 'MAT', titleField: 'name', search: ['name', 'specification', 'hsnCode'], defaultSort: 'name', populate: ['preferredSupplier'] },
  { key: 'suppliers', label: 'Supplier', model: Supplier, codePrefix: 'SUP', titleField: 'name', search: ['name', 'contactPerson', 'email', 'city'], defaultSort: 'name' },
  {
    key: 'inventory', label: 'Stock balance', model: StockItem, titleField: 'material', search: [], populate: ['material', 'site', 'project'], defaultSort: '-updatedAt', sumField: 'value', methods: [],
  },
  {
    key: 'stock-movements', label: 'Stock movement', permission: 'inventory', model: StockMovement, codePrefix: 'STM', titleField: 'type', search: ['reference', 'notes'], dateField: 'date', defaultSort: '-date',
    populate: ['material', 'site', 'toSite', 'project', 'createdBy', 'purchaseOrder'], sumField: 'value', methods: ['create'], readOnly: ['project', 'value', 'balanceAfter', 'purchaseOrder'],
    beforeSave: applyMovement,
  },
  {
    key: 'purchases', label: 'Purchase order', model: PurchaseOrder, codePrefix: 'PO', titleField: 'supplier', search: ['notes'], dateField: 'orderDate', populate: ['supplier', 'project', 'site', 'quotation'], sumField: 'total',
    readOnly: ['subtotal', 'taxTotal', 'total', 'receivedDate'], editableIn: EDITABLE, deletableIn: ['draft', 'rejected', 'cancelled'],
    beforeSave: async (doc) => { for (const i of doc.items) i.receivedQty = 0; }, // only editable before ordering
    transitions: [
      ...approvalFlow,
      { name: 'order', label: 'Place order', from: ['approved'], to: 'ordered', permission: 'update' },
      { name: 'cancel', label: 'Cancel', from: ['draft', 'pending_approval', 'approved', 'ordered'], to: 'cancelled', permission: 'approve', noteRequired: true },
    ],
    beforeTransition: async (doc, t) => { if (t.name === 'order') doc.orderDate = new Date(); },
  },
  { key: 'equipment', label: 'Equipment', model: Equipment, codePrefix: 'EQP', titleField: 'name', search: ['name', 'make', 'modelNumber', 'serialNumber'], defaultSort: 'name', populate: ['project', 'site'], sumField: 'purchaseCost' },
  {
    key: 'maintenance', label: 'Maintenance job', model: Maintenance, codePrefix: 'MNT', titleField: 'title', search: ['title', 'vendor'], dateField: 'scheduledDate', defaultSort: '-scheduledDate', populate: ['equipment', 'project'], sumField: 'cost',
    readOnly: ['project', 'completedDate'], editableIn: ['scheduled', 'in_progress'], deletableIn: ['scheduled', 'cancelled'],
    beforeSave: async (doc) => { const e: any = await Equipment.findById(doc.equipment).select('project').lean(); doc.project = e?.project; },
    transitions: [
      { name: 'start', label: 'Start', from: ['scheduled'], to: 'in_progress', permission: 'update' },
      { name: 'complete', label: 'Complete', from: ['scheduled', 'in_progress'], to: 'completed', permission: 'update' },
      { name: 'cancel', label: 'Cancel', from: ['scheduled', 'in_progress'], to: 'cancelled', permission: 'update', noteRequired: true },
    ],
    beforeTransition: async (doc, t) => { if (t.name === 'complete') doc.completedDate = new Date(); },
    afterTransition: async (doc, t) => {
      const e = await Equipment.findOne({ _id: idOf(doc.equipment), company: doc.company, isDeleted: false } as any);
      if (!e || e.status === 'retired') return;
      const working = e.project ? 'in_use' : 'available';
      if (t.name === 'start') e.status = 'maintenance';
      else if (e.status === 'maintenance') e.status = working;
      if (t.name === 'complete') { e.lastServiceDate = doc.completedDate; if (doc.meterReading) e.meterHours = Math.max(e.meterHours ?? 0, doc.meterReading); }
      await e.save();
    },
  },
];
