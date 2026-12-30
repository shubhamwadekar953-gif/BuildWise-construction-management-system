import bcrypt from 'bcryptjs';
import { readFileSync } from 'fs';
import path from 'path';
import type { Actor } from '../interfaces';
import { env } from '../config/env';
import { Company, Project, StockMovement, User } from '../models';
import { actorFor } from '../services/auth.service';
import { createRoles } from '../services/company.service';
import { markMuster } from '../services/attendance.service';
import { receiveOrder } from '../services/inventory.service';
import * as svc from '../services/resource.service';
import { sendMessage, createChannel } from '../services/communication.service';
import { inTransaction } from '../config/database';
import { registerResources, resourceByKey } from '../resources/registry';
import { addPhoto } from '../services/photo.service';
import { saveUpload } from '../services/file.service';
import { addDays, idOf, utcDay } from '../utils/helpers';
import { dateHistory } from './seed-history';
import { drawSheet, writePdf, type Sheet } from './sample-files';

const PEOPLE: [string, string, string, string][] = [
  ['super', 'Ira Kulkarni', 'super_admin', 'Platform Operations'], ['admin', 'Rohan Deshpande', 'admin', 'Managing Director'],
  ['pm', 'Meera Joshi', 'project_manager', 'Senior Project Manager'], ['pm2', 'Arjun Nair', 'project_manager', 'Project Manager'],
  ['engineer', 'Kabir Shaikh', 'site_engineer', 'Site Engineer'], ['engineer2', 'Sneha Patil', 'site_engineer', 'Site Engineer'],
  ['supervisor', 'Dinesh Pawar', 'site_supervisor', 'Site Supervisor'], ['architect', 'Tara Menon', 'architect', 'Principal Architect'],
  ['accounts', 'Farhan Qureshi', 'accountant', 'Finance Manager'],
];

/** Loads a demo company through the application services, so every business rule applies to the sample data too. */
export async function seedDemo(password: string): Promise<{ emails: string[] }> {
  registerResources();
  const today = utcDay();
  const d = (n: number) => addDays(today, n);
  const company: any = await Company.create({ name: 'Sahyadri Constructions', legalName: 'Sahyadri Constructions Pvt. Ltd.', taxId: '27AAAAA0000A1Z5', email: 'office@sahyadri.example', phone: '+91 00 0000 1420', address: '4th Floor, Baner Road', city: 'Pune', state: 'Maharashtra', postalCode: '411045', currency: 'INR', settings: { expenseAutoApproveBelow: 5000 } } as any);
  const roles = await createRoles(company._id, true);
  const hash = await bcrypt.hash(password, env.BCRYPT_COST);
  const actors: Record<string, Actor> = {};
  const addUser = async (key: string, name: string, role: string, jobTitle: string, extra: object = {}) => {
    const u: any = await User.create({ company: company._id, name, email: `${key}@sahyadri.example`, password: hash, role: roles.get(role)._id, jobTitle, ...extra } as any);
    actors[key] = await actorFor({ sub: idOf(u), iat: Math.floor(Date.now() / 1000) + 5 });
  };
  for (const p of PEOPLE) await addUser(...p);
  const as = (k: string): Actor => { const a = actors[k]!; delete a.projectIds; return a; };
  const uid = (k: string) => actors[k]!.userId;
  const add = (who: string, key: string, body: object) => svc.create(resourceByKey(key), as(who), body as any);
  const go = (who: string, key: string, r: any, name: string, note?: string) => svc.transition(resourceByKey(key), as(who), idOf(r), name, { note });

  const clients: any[] = [];
  for (const [name, type, contactPerson, city] of [['Greenfield Estates', 'company', 'Nisha Rao', 'Pune'], ['Vertex Infotech', 'company', 'Sameer Gokhale', 'Pune'], ['Nashik Metro Rail Authority', 'government', 'A. V. Bhosale', 'Nashik'], ['Trident Logistics Parks', 'company', 'Pooja Malhotra', 'Chakan']] as const)
    clients.push(await add('admin', 'clients', { name, type, contactPerson, city, state: 'Maharashtra', email: `contact@${name.split(' ')[0]!.toLowerCase()}.example`, phone: '+91 00000 10000' }));
  await addUser('client', 'Nisha Rao', 'client', 'Director, Greenfield Estates', { client: clients[0]._id });

  const projectSpecs = [
    { name: 'Sahyadri Heights', photos: 'sahyadri', about: 'Residential tower development of two 22-storey towers with 96 apartments, a three-level podium and landscaped riverside deck.', address: 'Baner–Balewadi Road, Balewadi', type: 'residential', client: 0, manager: 'pm', team: ['engineer', 'supervisor', 'architect'], start: -210, end: 220, contractValue: 412_000_000, estimatedCost: 342_000_000, builtUpArea: 21_400, city: 'Pune', lat: 18.5679, lng: 73.7787, progress: 47 },
    { name: 'Skyline Business Park', photos: 'skyline', about: 'Commercial complex with nine office floors, two basements and a unitised glass façade for a single technology tenant.', address: 'Phase 2, Hinjawadi', type: 'commercial', client: 1, manager: 'pm', team: ['engineer2', 'architect'], start: -165, end: 230, contractValue: 268_000_000, estimatedCost: 224_000_000, builtUpArea: 14_800, city: 'Pune', lat: 18.5912, lng: 73.7389, progress: 41 },
    { name: 'Metro Infrastructure Project', photos: 'metro', about: 'Elevated metro viaduct of 1.8 km on 62 piers with one river crossing, built over a live road corridor.', address: 'Dwarka Circle to Old Gangapur Naka', type: 'infrastructure', client: 2, manager: 'pm2', team: ['engineer2'], start: -260, end: 45, contractValue: 385_000_000, estimatedCost: 322_000_000, builtUpArea: 18_900, city: 'Nashik', lat: 20.0063, lng: 73.7903, progress: 64 },
    { name: 'Grand City Shopping Mall', photos: 'mall', about: 'Four-level shopping mall with a central atrium, food court, six-screen cinema and parking for 640 cars.', address: 'Nagar Road, Kharadi', type: 'commercial', client: 0, manager: 'pm2', team: ['engineer'], start: 20, end: 560, contractValue: 310_000_000, estimatedCost: 258_000_000, builtUpArea: 21_000, city: 'Pune', lat: 18.5515, lng: 73.9414, progress: 0 },
    { name: 'Green Valley Villas', photos: 'villas', about: 'Gated residential development of 18 villas with a clubhouse, internal roads and rainwater harvesting.', address: 'Mulshi Road, Bhugaon', type: 'residential', client: 0, manager: 'pm', team: ['engineer'], start: -620, end: -190, contractValue: 128_000_000, estimatedCost: 106_000_000, builtUpArea: 7_800, city: 'Pune', lat: 18.5005, lng: 73.7514, progress: 100 },
    { name: 'Industrial Warehouse Development', photos: 'warehouse', about: 'Pre-engineered steel warehouse with 24 m clear spans, 14 dock levellers and an FM2 laser-screeded floor.', address: 'Plot B-14, MIDC Chakan Phase 2', type: 'industrial', client: 3, manager: 'pm2', team: ['engineer2'], start: -125, end: 95, contractValue: 96_000_000, estimatedCost: 79_000_000, builtUpArea: 11_200, city: 'Chakan', lat: 18.7606, lng: 73.8636, progress: 55 },
  ];
  const projects: any[] = [];
  const sites: any[] = [];
  for (const [i, p] of projectSpecs.entries()) {
    const status = p.progress === 100 ? 'completed' : p.progress === 0 ? 'planning' : 'active';
    const ms = [['Foundation complete', 0.2], ['Structure complete', 0.55], ['Services and finishes', 0.85], ['Handover', 1]] as const;
    const project = await add('admin', 'projects', {
      name: p.name, type: p.type, status, priority: i === 2 ? 'critical' : 'high', client: clients[p.client]._id, manager: uid(p.manager), team: p.team.map(uid), startDate: d(p.start), endDate: d(p.end), contractValue: p.contractValue, estimatedCost: p.estimatedCost, builtUpArea: p.builtUpArea,
      address: p.address, city: p.city, state: 'Maharashtra', latitude: p.lat, longitude: p.lng, progress: p.progress, description: p.about,
      milestones: ms.map(([title, f], k) => ({ title, dueDate: d(Math.round(p.start + (p.end - p.start) * f)), completedOn: d(Math.min(Math.round(p.start + (p.end - p.start) * f) + [6, -4, 9, 12][k]!, -9 - i * 3)), status: p.progress / 100 >= f ? 'completed' : p.progress / 100 >= f - 0.3 && p.progress ? 'in_progress' : 'pending' })),
    });
    if (status === 'completed') await Project.updateOne({ _id: project._id }, { actualEndDate: d(p.end + 12), 'milestones.3.completedOn': d(p.end + 12) });
    projects.push(project);
    sites.push(await add('admin', 'sites', { name: `${p.name} – Main site`, project: project._id, supervisor: i === 0 ? uid('supervisor') : undefined, address: p.address, city: p.city, latitude: p.lat, longitude: p.lng, geofenceRadiusM: 250, area: p.builtUpArea * 1.4, startDate: d(p.start), permitNumber: `${['PMC', 'PMRDA', 'NMC', 'PMC', 'PMRDA', 'MIDC'][i]}/BP/${2400 + i}`, permitExpiry: d(i === 1 ? 21 : 240), status: status === 'completed' ? 'closed' : 'active' }));
  }
  const store = await add('admin', 'sites', { name: 'Sahyadri Heights – Tower 2 yard', project: projects[0]._id, city: 'Pune', latitude: 18.5685, longitude: 73.7799 });

  const suppliers: any[] = [];
  for (const [name, category] of [['Deccan Cement Depot', 'cement'], ['Bhavani Steel Traders', 'steel'], ['Mula Aggregates', 'aggregates'], ['Lumen Electricals', 'electrical'], ['Jaldhara Pipes', 'plumbing'], ['Rangoli Finishes', 'finishes'], ['Kalyani Ready Mix', 'cement']] as const)
    suppliers.push(await add('admin', 'suppliers', { name, category, contactPerson: 'Sales desk', email: `sales@${name.split(' ')[0]!.toLowerCase()}.example`, phone: '+91 00 0000 2000', city: 'Pune', state: 'Maharashtra', paymentTermsDays: suppliers.length % 2 ? 45 : 30, rating: [4, 5, 3, 4, 4, 3, 5][suppliers.length] }));
  const contractors: any[] = [];
  for (const [name, trade, exp] of [['Shree Civil Works', 'civil', 400], ['Prakash Electricals', 'electrical', 18], ['Omkar Plumbing Services', 'plumbing', 200], ['Trishul Steel Erectors', 'steel', 145], ['Konkan Façade Systems', 'general', 72]] as const)
    contractors.push(await add('admin', 'contractors', { name, trade, contactPerson: 'Site office', phone: '+91 00000 20000', email: `office@${name.split(' ')[0]!.toLowerCase()}.example`, licenseNumber: `LIC-${trade.toUpperCase()}-88`, licenseExpiry: d(exp), insuranceExpiry: d(300), city: 'Pune', rating: 4 }));

  const materials: any[] = [];
  for (const [name, category, unit, rate, reorder, qty, lead, sup] of [['OPC 53 cement', 'cement', 'bag', 385, 300, 600, 5, 0], ['TMT bar 12 mm', 'steel', 'tonne', 58_500, 8, 20, 10, 1], ['River sand', 'aggregates', 'cum', 2_100, 40, 80, 4, 2], ['20 mm aggregate', 'aggregates', 'cum', 1_450, 40, 100, 4, 2], ['AAC block 200 mm', 'bricks_blocks', 'nos', 62, 1500, 4000, 7, 2], ['FR copper wire 2.5 sqmm', 'electrical', 'rm', 34, 800, 2000, 6, 3], ['CPVC pipe 25 mm', 'plumbing', 'rm', 118, 600, 1500, 6, 4], ['Vitrified tile 800 x 800', 'finishes', 'sqm', 740, 400, 1200, 12, 5], ['Exterior emulsion paint', 'finishes', 'litre', 265, 200, 600, 5, 5], ['Shuttering plywood 12 mm', 'timber', 'nos', 1_480, 120, 300, 7, 0], ['Safety helmets and harness sets', 'consumables', 'set', 1_150, 40, 100, 3, 0], ['Structural steel sections', 'steel', 'tonne', 72_000, 15, 40, 14, 1]] as const)
    materials.push(await add('admin', 'materials', { name, category, unit, standardRate: rate, reorderLevel: reorder, reorderQty: qty, leadTimeDays: lead, preferredSupplier: suppliers[sup]._id }));

  // Buy stock through the full purchase workflow, then consume it.
  const volume = [5, 3, 4, 1, 1, 1];
  const purchase = async (pi: number, sup: number, items: [number, number, number?][], ordered: number, expected: number, receivedOn: number | null, share = 1) => {
    const who = projectSpecs[pi]!.team.includes('engineer') ? 'engineer' : 'engineer2';
    const po = await add(who, 'purchases', { supplier: suppliers[sup]._id, project: projects[pi]._id, site: sites[pi]._id, orderDate: d(ordered), expectedDate: d(expected), items: items.map(([m, quantity, rate]) => ({ material: materials[m]._id, description: materials[m].name, quantity: quantity * volume[pi]!, unit: materials[m].unit, rate: rate ?? materials[m].standardRate, taxRate: 18 })) });
    await go(who, 'purchases', po, 'submit');
    await go(projectSpecs[pi]!.manager, 'purchases', po, 'approve');
    await go(projectSpecs[pi]!.manager, 'purchases', po, 'order');
    if (receivedOn !== null) await inTransaction(async () => {
      const doc = await svc.load(resourceByKey('purchases'), as('admin'), idOf(po));
      await receiveOrder(doc, as(who), doc.items.map((i: any) => ({ itemId: idOf(i), quantity: Math.floor(i.quantity * share) })));
      doc.orderDate = d(ordered);
      if (doc.receivedDate) doc.receivedDate = d(receivedOn);
      await doc.save();
      await StockMovement.collection.updateMany({ purchaseOrder: doc._id }, { $set: { date: d(receivedOn) } });
    });
    return po;
  };
  const po1 = await purchase(0, 0, [[0, 1800]], -75, -68, -69);
  const steel0 = await purchase(0, 1, [[1, 42]], -72, -60, -61);
  await purchase(0, 2, [[2, 260], [3, 320], [4, 9000]], -70, -64, -58);
  const po2 = await purchase(1, 1, [[1, 60, 57_900]], -60, -48, -49);
  await purchase(1, 0, [[0, 2200]], -58, -52, -53);
  await purchase(2, 0, [[0, 700], [2, 90]], -40, -33, -33);
  await purchase(1, 3, [[5, 6000]], -9, -2, null);
  await purchase(0, 0, [[0, 900]], -6, 4, 0, 0.4);
  const steel5 = await purchase(5, 1, [[11, 118], [1, 26]], -52, -40, -38);
  await purchase(5, 0, [[0, 3400]], -34, -28, -29);
  await purchase(0, 4, [[6, 480]], -30, -24, -25);
  await purchase(1, 5, [[7, 420], [8, 210]], -26, -14, -11);
  await purchase(0, 0, [[9, 64], [10, 9]], -44, -38, -38);
  for (const [pi, mi, per] of [[5, 11, 12.4], [5, 0, 260], [0, 0, 210], [0, 1, 4.2], [0, 2, 25], [0, 3, 32], [0, 4, 780], [1, 0, 165], [1, 1, 3.6], [2, 0, 62], [2, 2, 7]] as const)
    for (let w = pi === 5 ? 3 : 7; w >= 0; w--) await add('admin', 'stock-movements', { type: 'consumption', material: materials[mi]._id, site: sites[pi]._id, quantity: Math.round(per * volume[pi]! * (0.82 + ((w * 7 + mi * 3) % 5) * 0.08) * 10) / 10, date: d(-w * 7 - 1), reference: 'Weekly issue' });
  await add('engineer', 'stock-movements', { type: 'transfer', material: materials[4]._id, site: sites[0]._id, toSite: store._id, quantity: 600, date: d(-3), reference: 'Tower 2 shift' });
  const draftPo = await add('engineer', 'purchases', { supplier: suppliers[1]._id, project: projects[0]._id, site: sites[0]._id, expectedDate: d(12), items: [{ material: materials[1]._id, description: 'TMT bar 12 mm', quantity: 20, unit: 'tonne', rate: 58_900, taxRate: 18 }] });
  await go('engineer', 'purchases', draftPo, 'submit');

  // Budgets, expenses, invoices and payments
  for (const [i, p] of projectSpecs.entries()) {
    const e = p.estimatedCost;
    const b = await add(i === 3 ? 'pm2' : 'accounts', 'budgets', { name: `${p.name} – baseline`, project: projects[i]._id, contingencyPercent: 5, lines: [['materials', 0.42], ['labour', 0.22], ['subcontract', 0.18], ['equipment', 0.09], ['permits', 0.03], ['overheads', 0.06]].map(([category, f]) => ({ category, amount: Math.round((e / 1.05) * (f as number) / 1000) * 1000 })) });
    await go(i === 3 ? 'pm2' : 'accounts', 'budgets', b, 'submit');
    if (i !== 3) await go('admin', 'budgets', b, 'approve');
  }
  for (const [pi, scale] of [[0, 6.3], [1, 3.6], [2, 8.6], [5, 1.8]] as const)
    for (let m = 5; m >= 0; m--) for (const [category, title, amt] of [['labour', 'Labour payroll', 1_650_000], ['equipment', 'Crane and mixer hire', 420_000], ['overheads', 'Site office and utilities', 180_000], ['subcontract', 'Shuttering gang bill', 780_000]] as const) {
      const ex = await add('accounts', 'expenses', { title: `${title} – ${d(-m * 30 - 4).toISOString().slice(0, 7)}`, project: projects[pi]._id, category, date: d(-m * 30 - 4), amount: Math.round(amt * scale * (0.86 + ((m * 3 + pi) % 4) * 0.07)), paymentMethod: 'bank_transfer', reference: `UTR${9000 + m}` });
      await go('accounts', 'expenses', ex, 'submit');
      await go('admin', 'expenses', ex, 'approve');
    }
  const old = await add('accounts', 'expenses', { title: 'Green Valley Villas – consolidated construction cost', project: projects[4]._id, category: 'other', date: d(-200), amount: 103_400_000, notes: 'Migrated closing balance' });
  await go('accounts', 'expenses', old, 'submit'); await go('admin', 'expenses', old, 'approve');
  const petty = await add('engineer', 'expenses', { title: 'Safety signage', project: projects[0]._id, category: 'other', date: d(-2), amount: 3_200, paymentMethod: 'upi' });
  await go('engineer', 'expenses', petty, 'submit');
  const pend = await add('engineer', 'expenses', { title: 'Dewatering pump repair', project: projects[0]._id, category: 'equipment', date: d(-1), amount: 28_500, taxAmount: 5_130 });
  await go('engineer', 'expenses', pend, 'submit');

  const bill = async (pi: number, title: string, amount: number, issued: number, paid: number, when = issued + 18) => {
    const inv = await add('accounts', 'invoices', { type: 'receivable', client: clients[projectSpecs[pi]!.client]._id, project: projects[pi]._id, issueDate: d(issued), dueDate: d(issued + 30), items: [{ description: title, quantity: 1, unit: 'lump_sum', rate: amount, taxRate: 18 }] });
    await go('accounts', 'invoices', inv, 'issue');
    if (paid) await add('accounts', 'payments', { invoice: inv._id, amount: Math.round(inv.total * paid), date: d(Math.min(0, when)), method: 'bank_transfer', reference: `NEFT${Math.abs(issued)}${pi}` });
  };
  await bill(0, 'RA bill 1: mobilisation and excavation', 31_000_000, -170, 1); await bill(0, 'RA bill 2: raft foundation', 46_500_000, -112, 1); await bill(0, 'RA bill 3: podium and levels 1 to 6', 58_200_000, -48, 0.6); await bill(0, 'RA bill 4: levels 7 to 12', 36_800_000, -10, 0);
  await bill(1, 'RA bill 1: piling and raft', 42_500_000, -128, 1); await bill(1, 'RA bill 2: basements and ground floor', 48_200_000, -55, 0.5); await bill(2, 'RA bill 1: foundations and piers P14 to P38', 88_000_000, -200, 1); await bill(2, 'RA bill 2: pier caps', 72_400_000, -96, 0.4); await bill(4, 'Final bill: Green Valley Villas', 18_600_000, -180, 1);
  await bill(5, 'RA bill 1: ground improvement and foundations', 21_400_000, -74, 1); await bill(5, 'RA bill 2: portal frame erection', 24_900_000, -14, 0);
  for (const [po, sup, pi, amount, paid] of [[po1, 0, 0, 1800 * 5 * 385, 1], [po2, 1, 1, 60 * 3 * 57_900, 0]] as const) {
    const inv = await add('accounts', 'invoices', { type: 'payable', supplier: suppliers[sup]._id, project: projects[pi]._id, purchaseOrder: po._id, category: 'materials', vendorInvoiceNo: `V-${1200 + sup}`, issueDate: d(-45), dueDate: d(-15), items: [{ description: 'Material supply', quantity: 1, unit: 'lump_sum', rate: amount, taxRate: 18 }] });
    await go('accounts', 'invoices', inv, 'issue');
    if (paid) await add('accounts', 'payments', { invoice: inv._id, amount: inv.total, date: d(-20), method: 'bank_transfer', reference: 'NEFT-PAY-81' });
  }

  // Ready-mix concrete is billed monthly against delivery notes, the steel after each delivery.
  const supply = async (pi: number, sup: number, no: string, text: string, amount: number, issued: number, purchaseOrder?: any) => {
    const inv = await add('accounts', 'invoices', { type: 'payable', supplier: suppliers[sup]._id, project: projects[pi]._id, purchaseOrder: purchaseOrder?._id, category: 'materials', vendorInvoiceNo: no, issueDate: d(issued), dueDate: d(issued + 30), items: [{ description: text, quantity: 1, unit: 'lump_sum', rate: amount, taxRate: 18 }] });
    await go('accounts', 'invoices', inv, 'issue');
    if (issued < -30) await add('accounts', 'payments', { invoice: inv._id, amount: inv.total, date: d(issued + 27), method: 'bank_transfer', reference: `NEFT-${no}` });
  };
  for (const [pi, monthly] of [[0, 7_900_000], [1, 5_200_000], [2, 8_800_000], [5, 2_300_000]] as const)
    for (let m = pi === 5 ? 3 : 5; m >= 1; m--) await supply(pi, 6, `KRM-${pi + 1}${60 - m}`, 'Ready-mix concrete, M30 to M40', Math.round(monthly * (0.84 + ((m * 5 + pi) % 6) * 0.06)), -m * 30 + 6);
  await supply(0, 1, 'BST-2210', 'TMT reinforcement', 42 * 5 * 58_500, -58, steel0);
  await supply(5, 1, 'BST-2231', 'Structural steel sections and TMT', 118 * 72_000 + 26 * 58_500, -36, steel5);

  // Tendering
  const tender = await add('pm', 'tenders', { title: 'Electrical works: Sahyadri Heights', project: projects[0]._id, type: 'selective', vendorType: 'contractor', estimatedValue: 10_600_000, securityDeposit: 100_000, submissionDeadline: d(9), scope: 'Supply, installation and testing of internal electrical works for 96 apartments, common areas and pump room.' });
  await go('pm', 'tenders', tender, 'publish');
  for (const [c, rate] of [[1, 104_000], [0, 111_500]] as const) {
    const q = await add('pm', 'quotations', { title: `Electrical works offer: ${contractors[c].name}`, tender: tender._id, project: projects[0]._id, vendorType: 'contractor', contractor: contractors[c]._id, validUntil: d(45), deliveryDays: 120 - c * 10, items: [{ description: 'Internal electrical works per apartment', quantity: 96, unit: 'nos', rate, taxRate: 18 }] });
    await go('pm', 'quotations', q, 'submit');
  }
  const wo = await add('pm', 'work-orders', { title: 'RCC frame, levels 7 to 14', project: projects[0]._id, site: sites[0]._id, contractor: contractors[0]._id, startDate: d(-20), endDate: d(55), items: [{ description: 'Shuttering and concreting', quantity: 9800, unit: 'sqm', rate: 1_180, taxRate: 18 }] });
  await go('pm', 'work-orders', wo, 'submit'); await go('admin', 'work-orders', wo, 'approve'); await go('pm', 'work-orders', wo, 'start');
  const wo2 = await add('pm2', 'work-orders', { title: 'Viaduct deck waterproofing', project: projects[2]._id, site: sites[2]._id, contractor: contractors[2]._id, startDate: d(6), endDate: d(24), items: [{ description: 'Membrane waterproofing', quantity: 7600, unit: 'sqm', rate: 640, taxRate: 18 }] });
  await go('pm2', 'work-orders', wo2, 'submit');
  const wo3 = await add('pm2', 'work-orders', { title: 'Portal frame and purlin erection', project: projects[5]._id, site: sites[5]._id, contractor: contractors[3]._id, startDate: d(-46), endDate: d(12), items: [{ description: 'Structural steel erection', quantity: 118, unit: 'tonne', rate: 14_500, taxRate: 18 }] });
  await go('pm2', 'work-orders', wo3, 'submit'); await go('admin', 'work-orders', wo3, 'approve'); await go('pm2', 'work-orders', wo3, 'start');
  await add('pm', 'work-orders', { title: 'Façade mock-up and bracket fixing', project: projects[1]._id, site: sites[1]._id, contractor: contractors[4]._id, startDate: d(8), endDate: d(64), items: [{ description: 'Unitised façade brackets', quantity: 620, unit: 'nos', rate: 1_950, taxRate: 18 }] });

  // People on site
  for (const [name, designation, department, user, pi] of [['Kabir Shaikh', 'Site Engineer', 'engineering', 'engineer', 0], ['Sneha Patil', 'Site Engineer', 'engineering', 'engineer2', 1], ['Dinesh Pawar', 'Site Supervisor', 'site_operations', 'supervisor', 0], ['Farhan Qureshi', 'Finance Manager', 'finance', 'accounts', null], ['Leela Fernandes', 'Procurement Officer', 'procurement', null, null], ['Vikas Thorat', 'Safety Officer', 'safety', null, 0], ['Anjali Bhatt', 'Planning Engineer', 'engineering', null, 2], ['Rahul Salunkhe', 'Quality Engineer', 'engineering', null, 1], ['Zoya Mistry', 'HR Executive', 'hr', null, null], ['Nitin Kadam', 'Store Keeper', 'site_operations', null, 5]] as const)
    await add('admin', 'employees', { name, designation, department, joiningDate: d(-700), salary: ({ 'Finance Manager': 118_000, 'Safety Officer': 54_000, 'Store Keeper': 34_000, 'HR Executive': 46_000 } as Record<string, number>)[designation] ?? 72_000, project: pi === null ? undefined : projects[pi]._id, user: user ? uid(user) : undefined, email: `${name.split(' ')[0]!.toLowerCase()}@sahyadri.example`, phone: '+91 00000 30000' });
  const crews = [0, 1, 2, 5];
  const workers: any[][] = [[], [], [], []];
  for (const [i, name] of ['Ramesh Yadav', 'Suresh Kale', 'Imran Ansari', 'Ganesh More', 'Bablu Prasad', 'Mohan Lal', 'Santosh Jadhav', 'Raju Bind', 'Pintu Sahani', 'Kishor Mane', 'Anil Gaikwad', 'Javed Khan', 'Deepak Rathod', 'Vijay Chavan', 'Sunil Bhil', 'Manoj Ram', 'Harish Gowda', 'Dilip Koli', 'Shankar Naik', 'Yusuf Pathan', 'Bharat Meena'].entries()) {
    const crew = i < 8 ? 0 : i < 13 ? 1 : i < 16 ? 2 : 3;
    const pi = crews[crew]!;
    workers[crew]!.push(await add('admin', 'labour', { name, trade: ['masonry', 'carpentry', 'steel', 'general'][i % 4], skillLevel: ['skilled', 'semi_skilled', 'skilled', 'unskilled'][i % 4], dailyWage: [950, 850, 1000, 650][i % 4], contractor: contractors[crew === 3 ? 3 : 0]._id, project: projects[pi]._id, site: sites[pi]._id, joiningDate: d(-120) }));
  }
  for (let day = 75; day >= 0; day--) if (day === 0 || d(-day).getUTCDay() !== 0) for (const [pi, site] of crews.entries())
    await markMuster(as('admin'), { site: idOf(sites[site]), date: d(-day), entries: workers[pi]!.map((w, i) => ({ labour: idOf(w), status: (i * 5 + day * 3) % 11 === 0 ? 'absent' : (i + day) % 13 === 0 ? 'half_day' : 'present', overtimeHours: (i + day) % 6 === 0 ? 2 : 0 })) });
  await add('admin', 'architects', { name: 'Tara Menon', firm: 'Menon Studio', specialization: 'building', licenseNumber: 'CA/2009/44120', licenseExpiry: d(500), projects: [projects[0]._id, projects[1]._id], user: uid('architect'), email: 'tara@menonstudio.example' });
  await add('admin', 'engineers', { name: 'Hemant Kulkarni', discipline: 'structural', licenseNumber: 'SE-1182', licenseExpiry: d(320), experienceYears: 21, projects: [projects[0]._id, projects[2]._id], email: 'hemant@struct.example' });

  // Execution
  const act: Record<string, any> = {};
  for (const [k, wbs, name, s, e, progress, deps, ms] of [['a', '1.1', 'Mobilisation and excavation', -210, -170, 100, [], false], ['b', '1.2', 'Foundation and plinth', -169, -115, 100, ['a'], false], ['c', '2.1', 'RCC frame: podium to level 6', -114, -50, 100, ['b'], false], ['d', '2.2', 'RCC frame: levels 7 to 22', -49, 25, 58, ['c'], false], ['e', '2.3', 'Structure topped out', 26, 26, 0, ['d'], true], ['f', '3.1', 'Blockwork', -20, 60, 22, ['c'], false], ['g', '3.2', 'Electrical rough-in', 27, 95, 0, ['d'], false], ['h', '3.3', 'Plumbing rough-in', 27, 85, 0, ['d'], false], ['i', '4.1', 'Plaster and finishes', 96, 190, 0, ['f', 'g', 'h'], false], ['j', '4.2', 'Testing and handover', 191, 220, 0, ['i'], false]] as [string, string, string, number, number, number, string[], boolean][])
    act[k] = await add('pm', 'schedule', { name, wbs, project: projects[0]._id, startDate: d(s), endDate: d(e), progress, isMilestone: ms, dependencies: deps.map((x) => act[x]._id), assignee: uid('engineer') });
  for (const [title, pi, who, status, priority, due] of [['Cast level 13 slab', 0, 'engineer', 'in_progress', 'critical', 2], ['Check rebar for level 13', 0, 'engineer', 'review', 'high', 0], ['Submit cube test results', 0, 'engineer', 'todo', 'high', -3], ['Update shaft opening drawings', 0, 'architect', 'in_progress', 'medium', 5], ['Fix edge protection on level 12', 0, 'supervisor', 'todo', 'critical', -1], ['Order AAC blocks for level 5', 0, 'engineer', 'done', 'medium', -8], ['Confirm lift pit levels', 0, 'engineer', 'blocked', 'high', 4], ['Basement waterproofing test', 1, 'engineer2', 'in_progress', 'high', 3], ['Finalise façade mock-up', 1, 'architect', 'todo', 'medium', 12], ['Close snag list for raft', 1, 'engineer2', 'done', 'low', -15], ['Launch girder inspection', 2, 'engineer2', 'todo', 'critical', -6], ['Bearing pad alignment', 2, 'engineer2', 'in_progress', 'high', -2], ['Prepare deck concrete pour plan', 2, 'pm2', 'todo', 'high', 1], ['Torque check on rafter splices', 5, 'engineer2', 'in_progress', 'high', 2], ['Approve dock leveller drawings', 5, 'pm2', 'todo', 'medium', 7], ['Collect fire NOC for the mall', 3, 'pm2', 'in_progress', 'high', 9], ['Soil report review', 3, 'engineer', 'todo', 'medium', 11]] as [string, number, string, string, string, number][])
    await add('admin', 'tasks', { title, project: projects[pi]._id, assignee: uid(who), status, priority, startDate: d(due - 6), dueDate: d(due), checklist: status === 'in_progress' ? [{ text: 'Method statement approved', done: true }, { text: 'Material available', done: true }, { text: 'Area handed over', done: false }] : [] });
  for (const [day, progress, weather, text] of [[3, 46, 'clear', 'Completed column reinforcement on level 13. Blockwork continued on level 4.'], [2, 46.5, 'cloudy', 'Slab shuttering 70% complete. Electrical conduits started in bays A to C.'], [1, 47, 'clear', 'Slab shuttering completed. Rebar laying in progress, inspection requested.']] as const) {
    const r = await add('engineer', 'daily-reports', { project: projects[0]._id, site: sites[0]._id, date: d(-day), weather, temperature: 29, workSummary: text, progress, labourCount: 7, workItems: [{ activity: 'Slab shuttering', quantity: 120, unit: 'sqm', location: 'Level 13' }] });
    await go('engineer', 'daily-reports', r, 'submit');
    if (day > 1) await go('pm', 'daily-reports', r, 'approve');
  }
  await add('engineer2', 'daily-reports', { project: projects[1]._id, site: sites[1]._id, date: d(-1), weather: 'rain', delayHours: 3, workSummary: 'Rain stopped external work for three hours. Basement wall curing continued.', progress: 41, labourCount: 5, issues: 'Water logging near ramp.' });

  const diary: Record<number, string[]> = {
    2: ['Segment S14 lifted and aligned between P21 and P22.', 'Epoxy joint cured. Temporary prestress released on span 21.', 'Pier cap reinforcement tied at P34. Traffic diversion held without incident.', 'Parapet casting continued on spans 12 to 15.', 'Launcher moved to P23. Bearing seats checked.', 'Deck drainage spouts fixed on spans 8 to 11.'],
    5: ['Grid 7 rafters bolted and torque marked.', 'Purlin fixing completed on bays 4 to 6.', 'Floor panel 3 poured and power floated, 640 sqm.', 'Joint cutting on panel 3. Curing compound applied.', 'Roof sheeting started from the north gable.'],
    1: ['Level 8 slab stripped. Props kept on level 7.', 'Façade brackets surveyed on the road side.', 'Block walls started on level 3 core.', 'Fire riser pipework fixed up to level 4.'],
  };
  for (const [key, texts] of Object.entries(diary)) for (const [k, text] of texts.entries()) {
    const pi = Number(key); const day = texts.length - k + 1; const who = 'engineer2';
    const r = await add(who, 'daily-reports', { project: projects[pi]._id, site: sites[pi]._id, date: d(-day), weather: ['clear', 'cloudy', 'clear', 'clear'][k % 4], temperature: 26 + (k % 5), workSummary: text, progress: projectSpecs[pi]!.progress, labourCount: [0, 34, 52, 0, 0, 28][pi]! + (k * 3) % 7 });
    await go(who, 'daily-reports', r, 'submit'); await go(projectSpecs[pi]!.manager, 'daily-reports', r, 'approve');
  }

  // Equipment, quality, safety, engagement
  const kit: any[] = [];
  for (const [name, category, pi, status, last, rate, make, model, cost, hours, ownership] of [
    ['Tower crane TC-1', 'lifting', 0, 'in_use', -88, 2_400, 'Potain', 'MC 125', 14_500_000, 4_860, 'owned'], ['Concrete mixer 10/7', 'concreting', 0, 'in_use', -40, 350, 'Universal', 'RM 800', 420_000, 2_140, 'owned'],
    ['Excavator 20 t', 'earthmoving', 1, 'in_use', -97, 1_900, 'Tata Hitachi', 'EX 200', 5_600_000, 6_230, 'owned'], ['DG set 125 kVA', 'power', 2, 'in_use', -20, 900, 'Cummins', 'C125D5', 1_150_000, 3_480, 'owned'],
    ['Passenger hoist', 'lifting', null, 'available', -60, 800, 'Alimak', 'Scando 450', 3_900_000, 1_720, 'owned'], ['Rough-terrain crane 25 t', 'lifting', 5, 'in_use', -34, 3_100, 'ACE', 'RT 25', 9_800_000, 2_910, 'rented'],
    ['Transit mixer 6 cum', 'transport', 1, 'in_use', -52, 1_250, 'Ashok Leyland', '2820', 4_400_000, 5_030, 'leased'], ['Tipper 16 cum', 'transport', 2, 'in_use', -71, 1_100, 'BharatBenz', '2828C', 4_700_000, 6_610, 'owned'],
    ['Cuplock scaffolding set', 'scaffolding', 1, 'in_use', -30, 260, 'Layher', 'Allround', 1_900_000, 0, 'rented'], ['Wheel loader', 'other', 5, 'maintenance', -101, 1_400, 'Volvo', 'L60H', 7_200_000, 4_150, 'owned'], ['Rotary hammer kit', 'tools', 0, 'in_use', -18, 60, 'Hilti', 'TE 30', 86_000, 410, 'owned'],
  ] as const)
    kit.push(await add('admin', 'equipment', { name, category, status, make, modelNumber: model, serialNumber: `SN-${4400 + kit.length}`, ownership, project: pi === null ? undefined : projects[pi]._id, site: pi === null ? undefined : sites[pi]._id, purchaseDate: d(-900), purchaseCost: cost, hourlyRate: rate, meterHours: hours, serviceIntervalDays: 90, lastServiceDate: d(last) }));
  for (const [e, type, title, when, cost, done] of [[1, 'breakdown', 'Drum gearbox failure', -120, 18_000, true], [1, 'breakdown', 'Motor burnout', -62, 24_500, true], [0, 'preventive', 'Quarterly crane service', 2, 35_000, false]] as const) {
    const m = await add('admin', 'maintenance', { equipment: kit[e]._id, type, title, scheduledDate: d(when), cost, vendor: 'ACE Service', downtimeHours: done ? 16 : 0 });
    if (done) { await go('admin', 'maintenance', m, 'complete'); }
  }
  await svc.update(resourceByKey('equipment'), as('admin'), idOf(kit[1]), { lastServiceDate: d(-40) });
  const q1 = await add('engineer', 'quality', { title: 'Level 12 slab pre-pour check', project: projects[0]._id, site: sites[0]._id, type: 'concrete', inspector: uid('engineer'), scheduledDate: d(-24), checklist: [{ item: 'Cover blocks placed at 1 m grid', result: 'pass' }, { item: 'Shuttering level and plumb', result: 'pass' }, { item: 'Conduits fixed', result: 'na' }] });
  await go('engineer', 'quality', q1, 'pass');
  const q2 = await add('engineer2', 'quality', { title: 'Pier cap bearing seats', project: projects[2]._id, site: sites[2]._id, type: 'concrete', inspector: uid('engineer2'), scheduledDate: d(-5), checklist: [{ item: 'Seat level within 2 mm', result: 'fail', remarks: '6 mm high at P3' }, { item: 'Surface finish', result: 'pass' }] });
  await go('engineer2', 'quality', q2, 'fail', 'Seat at P3 is 6 mm high. Grind and recheck.');
  await add('engineer', 'quality', { title: 'Level 13 rebar inspection', project: projects[0]._id, site: sites[0]._id, type: 'steel', inspector: uid('engineer'), scheduledDate: d(0), checklist: ['Bar diameter and spacing', 'Lap length', 'Cover'].map((item) => ({ item })) });
  await add('supervisor', 'safety', { title: 'Missing edge protection on level 12', type: 'hazard', severity: 'high', project: projects[0]._id, site: sites[0]._id, occurredAt: d(-1), description: 'Guard rail removed on the east side for material loading and not put back.', assignee: uid('supervisor'), dueDate: d(1) });
  await add('engineer2', 'safety', { title: 'Weekly toolbox talk: working at height', type: 'toolbox_talk', severity: 'low', project: projects[1]._id, site: sites[1]._id, occurredAt: d(-4), description: 'Covered harness inspection and anchor points. 24 attendees.' });
  for (const [who, title, pi, type, day, items, finish, note] of [
    ['engineer2', 'Basement raft concrete, zone B', 1, 'concrete', -62, [['Cube strength at 28 days', 'pass'], ['Surface cracks', 'pass'], ['Curing record complete', 'pass']], 'pass', ''], ['engineer2', 'Rafter splice bolt torque, grids 1 to 4', 5, 'steel', -12, [['Torque within 5% of value', 'pass'], ['Bolt marking complete', 'pass']], 'pass', ''],
    ['engineer2', 'Anchor bolt survey, grids 1 to 8', 5, 'steel', -70, [['Bolt group position within 3 mm', 'pass'], ['Projection length', 'pass']], 'pass', ''], ['engineer', 'Blockwork line and plumb, level 3', 0, 'masonry', -16, [['Plumb within 6 mm', 'pass'], ['Joint thickness', 'fail'], ['Lintel bearing', 'pass']], 'fail', 'Bed joints thicker than 12 mm on the north wall. Rebuild two courses.'],
    ['engineer2', 'Floor flatness survey, panel 3', 5, 'finishing', 3, [['FM2 tolerance', 'pending']], '', ''], ['engineer2', 'Prestress elongation check, span 22', 2, 'concrete', 5, [['Elongation within 5%', 'pending'], ['Wedge seating', 'pending']], '', ''], ['engineer', 'Final handover inspection, villas 1 to 18', 4, 'handover', -196, [['Snags closed', 'pass'], ['Services tested', 'pass']], 'pass', ''],
  ] as [string, string, number, string, number, [string, string][], string, string][]) {
    const q = await add(who, 'quality', { title, project: projects[pi]._id, site: sites[pi]._id, type, inspector: uid(who), scheduledDate: d(day), checklist: items.map(([item, result]) => ({ item, result })) });
    if (finish) await go(who, 'quality', q, finish, note || undefined);
  }
  for (const [who, title, pi, type, severity, day, description, extra, close] of [
    ['engineer2', 'Load swung close to scaffold during lift', 5, 'near_miss', 'high', -17, 'Tag line slipped while a rafter was being lifted. Nobody was in the exclusion zone.', { rootCause: 'Single tag line used in gusty wind.', correctiveAction: 'Two tag lines on every lift; stop above 35 km/h.' }, true],
    ['engineer2', 'Helmet not worn near launcher', 2, 'ppe_violation', 'medium', -8, 'Two helpers of the drainage crew entered the launcher area without helmets.', { correctiveAction: 'Crew briefed again and gate marshal instructed.' }, true],
    ['engineer', 'Cut finger while bending binding wire', 0, 'incident', 'low', -28, 'Minor cut, treated in the first aid room. Worker returned the same day.', { peopleAffected: 1, correctiveAction: 'Cut-resistant gloves issued to the bar bending gang.' }, true],
    ['engineer2', 'Loose earthing on panel board', 1, 'hazard', 'medium', -5, 'Earthing strip loose at the basement distribution board.', { dueDate: d(2) }, false],
    ['engineer2', 'Toolbox talk: night work on live roads', 2, 'toolbox_talk', 'low', -11, 'Covered barricades, reflective clothing and radio signals. 31 attendees.', {}, true], ['supervisor', 'Toolbox talk: slab edge protection', 0, 'toolbox_talk', 'low', -13, 'Covered guard rails and openings after shuttering is struck. 28 attendees.', {}, true],
  ] as [string, string, number, string, string, number, string, object, boolean][]) {
    const s = await add(who, 'safety', { title, type, severity, project: projects[pi]._id, site: sites[pi]._id, occurredAt: d(day), description, ...extra });
    if (close) await go('admin', 'safety', s, 'close');
  }
  await add('client', 'complaints', { subject: 'Clubhouse gate motor stops halfway', project: projects[4]._id, category: 'quality', priority: 'medium', description: 'The sliding gate stops halfway in the evening. Residents have to push it by hand.' });
  await add('client', 'complaints', { subject: 'Monthly progress photos arrive late', project: projects[0]._id, category: 'communication', priority: 'low', description: 'Photos for the lender report are needed by the 25th of each month.' });
  await add('supervisor', 'support', { subject: 'Check-in rejected at the Tower 2 yard', category: 'bug', priority: 'high', description: 'The phone says I am outside the site although I am standing at the yard gate.' });
  await add('accounts', 'support', { subject: 'Export of retention amounts', category: 'feature_request', priority: 'low', description: 'Please add the retention held per contractor to the payables report.' });
  const complaint = await add('client', 'complaints', { subject: 'Seepage mark in sample flat', project: projects[0]._id, category: 'quality', priority: 'high', description: 'A damp patch is visible on the bathroom ceiling of sample flat 302.' });
  await go('pm', 'complaints', complaint, 'start');
  await add('engineer', 'support', { subject: 'Cannot see Skyline Business Park in my project list', category: 'access', priority: 'medium', description: 'I am covering for Sneha next week and need access to that project.' });
  await add('pm', 'calendar', { title: 'Weekly site review: Sahyadri Heights', type: 'meeting', start: new Date(d(1).getTime() + 4.5 * 3_600_000), end: new Date(d(1).getTime() + 5.5 * 3_600_000), project: projects[0]._id, location: 'Site office', attendees: [uid('engineer'), uid('supervisor'), uid('architect')] });
  await add('pm', 'calendar', { title: 'Steel delivery', type: 'delivery', start: new Date(d(4).getTime() + 3 * 3_600_000), end: new Date(d(4).getTime() + 5 * 3_600_000), project: projects[0]._id, attendees: [uid('engineer')] });
  await add('pm2', 'calendar', { title: 'Municipal inspection of piers', type: 'inspection', start: new Date(d(6).getTime() + 5 * 3_600_000), end: new Date(d(6).getTime() + 7 * 3_600_000), project: projects[2]._id, attendees: [uid('engineer2')] });
  for (const [who, title, type, day, from, hours, pi, guests] of [
    ['pm', 'Weekly site review: Sahyadri Heights', 'meeting', -6, 10, 1, 0, ['engineer', 'supervisor']], ['pm', 'Weekly site review: Sahyadri Heights', 'meeting', -13, 10, 1, 0, ['engineer', 'supervisor']], ['pm', 'Weekly site review: Sahyadri Heights', 'meeting', 8, 10, 1, 0, ['engineer', 'supervisor']],
    ['pm', 'Façade mock-up review with client', 'meeting', -9, 15, 2, 1, ['architect']], ['pm', 'Level 12 slab pre-pour inspection', 'inspection', -24, 9, 2, 0, ['engineer']], ['pm', 'Cement delivery, 900 bags', 'delivery', -4, 8, 2, 0, ['engineer']],
    ['pm2', 'Girder launch, span 22', 'other', -11, 23, 5, 2, ['engineer2']], ['pm2', 'Metro authority progress meeting', 'meeting', -16, 11, 2, 2, ['engineer2']], ['pm2', 'Roof sheeting delivery', 'delivery', -7, 9, 3, 5, ['engineer2']], ['pm2', 'Portal frame alignment check', 'inspection', -20, 10, 3, 5, ['engineer2']],
    ['pm2', 'Dock leveller installation starts', 'other', 13, 9, 8, 5, ['engineer2']], ['pm2', 'Mall design freeze workshop', 'meeting', 15, 10, 4, 3, ['engineer']], ['pm', 'Fire officer visit', 'inspection', 10, 12, 1, 1, ['engineer2']], ['pm', 'RA bill 5 joint measurement', 'meeting', 18, 11, 3, 0, ['engineer']], ['pm', 'Passenger hoist load test', 'inspection', -2, 16, 1, 0, ['supervisor']],
  ] as [string, string, string, number, number, number, number, string[]][])
    await add(who, 'calendar', { title, type, start: new Date(d(day).getTime() + (from - 5.5) * 3_600_000), end: new Date(d(day).getTime() + (from + hours - 5.5) * 3_600_000), project: projects[pi]._id, attendees: guests.map(uid) });
  const launch: any = await createChannel(as('pm2'), { name: 'Metro launching crew', kind: 'group', project: idOf(projects[2]), members: ['engineer2', 'admin'].map(uid) });
  for (const [who, text] of [['pm2', 'Night window is confirmed, 23:00 to 05:00. Two lanes stay open.'], ['engineer2', 'Launcher is at P23. Bearing seats at P22 measured, all within 2 mm.'], ['engineer2', 'Seat at P3 still needs grinding, crew booked for tomorrow morning.'], ['pm2', 'Thanks. Send me the recheck sheet once it is signed.']] as const) await sendMessage(as(who), idOf(launch), text);
  const channel: any = await createChannel(as('pm'), { name: 'Sahyadri Heights site team', kind: 'group', project: idOf(projects[0]), members: ['engineer', 'supervisor', 'architect'].map(uid) });
  await sendMessage(as('engineer'), idOf(channel), 'Level 13 rebar is ready for checking from 3 pm.');
  await sendMessage(as('pm'), idOf(channel), 'Good. Tara, can you confirm the shaft opening sizes before we close the shuttering?');
  await sendMessage(as('architect'), idOf(channel), 'Revised opening is 1200 x 1500. Drawing goes out today.');
  const root = path.resolve(__dirname, '../../seed');
  const album: Record<string, { file: string; stage: string; caption: string; daysAgo: number; shared: boolean; cover?: true; credit: string }[]> = JSON.parse(readFileSync(path.join(root, 'photos.json'), 'utf8'));
  for (const [i, p] of projectSpecs.entries()) for (const { file, daysAgo, ...photo } of album[p.photos]!)
    await addPhoto(as(p.manager), idOf(projects[i]), { buffer: readFileSync(path.join(root, 'photos', file)) }, { ...photo, takenOn: d(-daysAgo) });

  const upload = (who: string, originalname: string, buffer: Buffer) => saveUpload(as(who), { originalname, buffer, size: buffer.length } as Express.Multer.File);
  const sheets: [number, 'draft' | 'under_review' | 'approved', string, Omit<Sheet, 'project'>][] = [
    [0, 'approved', 'architectural', { number: 'SH-A-201', title: 'Tower A south elevation', revision: 'R2', scale: '1:200', kind: 'elevation', blue: true, a: 22, b: 6 }],
    [0, 'approved', 'architectural', { number: 'SH-A-104', title: 'Typical apartment plan', revision: 'R3', scale: '1:50', kind: 'plan' }],
    [0, 'under_review', 'electrical', { number: 'SH-E-110', title: 'Lighting layout, typical floor', revision: 'R0', scale: '1:50', kind: 'services', blue: true }],
    [0, 'approved', 'structural', { number: 'SH-S-010', title: 'Raft and column layout', revision: 'R1', scale: '1:100', kind: 'foundation', a: 7, b: 4 }],
    [1, 'approved', 'architectural', { number: 'SB-A-200', title: 'Front elevation', revision: 'R1', scale: '1:150', kind: 'elevation', a: 9, b: 10 }],
    [1, 'under_review', 'structural', { number: 'SB-S-020', title: 'Basement column grid', revision: 'R2', scale: '1:100', kind: 'foundation', blue: true, a: 8, b: 5 }],
    [2, 'approved', 'structural', { number: 'MI-S-301', title: 'Viaduct elevation P14 to P18', revision: 'R4', scale: '1:250', kind: 'viaduct', blue: true }],
    [3, 'draft', 'architectural', { number: 'GC-A-001', title: 'Mall frontage, concept', revision: 'R0', scale: '1:200', kind: 'elevation', a: 4, b: 12 }],
    [4, 'approved', 'architectural', { number: 'GV-A-101', title: 'Villa type B ground floor', revision: 'R2', scale: '1:50', kind: 'plan', blue: true }],
    [5, 'approved', 'structural', { number: 'WH-S-100', title: 'Portal frame section', revision: 'R1', scale: '1:100', kind: 'portal', blue: true }],
  ];
  for (const [pi, status, discipline, sheet] of sheets) {
    // Whoever draws the sheet belongs to the project; someone else approves it.
    const who = projectSpecs[pi]!.team.includes('architect') ? 'architect' : projectSpecs[pi]!.manager;
    const file = await upload(who, `${sheet.number}-${sheet.revision}.png`, await drawSheet({ ...sheet, project: projectSpecs[pi]!.name }));
    const drawing = await add(who, 'drawings', { drawingNumber: sheet.number, title: sheet.title, discipline, project: projects[pi]._id, revision: sheet.revision, scale: sheet.scale, file: file._id });
    if (status !== 'draft') await go(who, 'drawings', drawing, 'submit');
    if (status === 'approved') await go('admin', 'drawings', drawing, 'approve');
  }
  const papers: [number, string, string, boolean, number | null, string[], [string, string][]][] = [
    [0, 'Construction agreement', 'contract', true, null, ['agreement', 'signed'], [['Scope', 'Construction of two 22-storey residential towers with podium, services and external development.'], ['Payment', 'Monthly running account bills, payable within 30 days of certification. Retention of 5% until handover.'], ['Defects liability', 'Twelve months from the date of handover.']]],
    [0, 'Commencement certificate', 'permit', true, 240, ['municipal'], [['Validity', 'Work may proceed up to the sanctioned height. Renew before the expiry date recorded in the register.'], ['Conditions', 'Display the site board, keep the debris management plan on site, and report the plinth level for checking.']]],
    [0, 'Concrete cube test report, level 12', 'report', false, null, ['quality', 'M40'], [['Result', 'Average 28-day strength 46.8 N/mm2 against 40 N/mm2 specified. Nine cubes tested, all passed.'], ['Remark', 'Concrete accepted. Continue with the approved mix design.']]],
    [1, 'Façade performance specification', 'specification', true, null, ['façade'], [['Performance', 'Air leakage, static water and structural tests on a full-size mock-up before production.'], ['Glass', 'Double-glazed units with a solar factor of 0.25 or lower.']]],
    [1, 'Fire safety provisional approval', 'permit', false, 21, ['fire'], [['Validity', 'Provisional approval for construction. The final certificate follows the wet riser and alarm test.']]],
    [2, 'Traffic diversion permission', 'permit', false, 12, ['traffic police'], [['Working hours', 'Girder launching between 23:00 and 05:00 only. Two lanes stay open at all times.'], ['Site rules', 'Marshals at both ends, reflective barricades and a recovery vehicle on standby.']]],
    [2, 'Girder launching method statement', 'specification', false, null, ['launching', 'safety'], [['Sequence', 'Check bearings, position the launcher, lift, align, release. Hold points are signed by the site engineer.'], ['Stop work', 'Stop when wind passes 40 km/h or visibility drops below 100 m.']]],
    [4, 'Completion certificate', 'certificate', true, null, ['handover'], [['Certificate', 'All 18 villas, the clubhouse and internal roads are complete and handed over to the client.']]],
    [5, 'Steel mill test certificates', 'certificate', false, null, ['steel'], [['Material', 'Sections in grade E350. Yield strength and elongation within the limits for each heat number.']]],
  ];
  for (const [pi, title, category, shared, expires, tags, sections] of papers) {
    const who = projectSpecs[pi]!.manager;
    const file = await upload(who, `${title.replace(/[^\w]+/g, '-')}.pdf`, await writePdf(title, [['Project', projectSpecs[pi]!.name], ['Location', `${projectSpecs[pi]!.address}, ${projectSpecs[pi]!.city}`], ['Category', category]], sections));
    await add(who, 'documents', { title, category, project: projects[pi]._id, visibility: shared ? 'client' : 'internal', tags, expiryDate: expires === null ? undefined : d(expires), file: file._id, description: sections[0]![1] });
  }
  await dateHistory(company._id);
  return { emails: Object.values(actors).map((a) => a.email) };
}
