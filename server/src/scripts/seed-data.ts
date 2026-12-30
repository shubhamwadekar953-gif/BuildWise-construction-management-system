import bcrypt from 'bcryptjs';
import type { Actor } from '../interfaces';
import { env } from '../config/env';
import { Company, Project, User } from '../models';
import { actorFor } from '../services/auth.service';
import { createRoles } from '../services/company.service';
import { markMuster } from '../services/attendance.service';
import { receiveOrder } from '../services/inventory.service';
import * as svc from '../services/resource.service';
import { sendMessage, createChannel } from '../services/communication.service';
import { inTransaction } from '../config/database';
import { registerResources, resourceByKey } from '../resources/registry';
import { addDays, idOf, utcDay } from '../utils/helpers';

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
  for (const [name, type, contactPerson, city] of [['Greenfield Estates', 'company', 'Nisha Rao', 'Pune'], ['Vertex Infotech', 'company', 'Sameer Gokhale', 'Pune'], ['Nashik Municipal Corporation', 'government', 'A. V. Bhosale', 'Nashik']] as const)
    clients.push(await add('admin', 'clients', { name, type, contactPerson, city, state: 'Maharashtra', email: `contact@${name.split(' ')[0]!.toLowerCase()}.example`, phone: '+91 00000 10000' }));
  await addUser('client', 'Nisha Rao', 'client', 'Director, Greenfield Estates', { client: clients[0]._id });

  const projectSpecs = [
    { name: 'Riverside Residences', type: 'residential', client: 0, manager: 'pm', team: ['engineer', 'supervisor', 'architect'], start: -210, end: 220, contractValue: 86_000_000, estimatedCost: 71_000_000, builtUpArea: 6200, city: 'Pune', lat: 18.5679, lng: 73.7787, progress: 38 },
    { name: 'Vertex Tech Park Block B', type: 'commercial', client: 1, manager: 'pm', team: ['engineer2', 'architect'], start: -150, end: 300, contractValue: 142_000_000, estimatedCost: 118_000_000, builtUpArea: 9800, city: 'Pune', lat: 18.5912, lng: 73.7389, progress: 31 },
    { name: 'Godavari Pedestrian Bridge', type: 'infrastructure', client: 2, manager: 'pm2', team: ['engineer2'], start: -260, end: 45, contractValue: 38_500_000, estimatedCost: 32_000_000, builtUpArea: 1100, city: 'Nashik', lat: 20.0063, lng: 73.7903, progress: 64 },
    { name: 'Greenfield Clubhouse', type: 'residential', client: 0, manager: 'pm2', team: ['engineer'], start: 20, end: 260, contractValue: 24_000_000, estimatedCost: 19_500_000, builtUpArea: 1400, city: 'Pune', lat: 18.5702, lng: 73.7811, progress: 0 },
    { name: 'Aundh Row Houses', type: 'residential', client: 0, manager: 'pm', team: ['engineer'], start: -620, end: -190, contractValue: 47_000_000, estimatedCost: 39_000_000, builtUpArea: 3400, city: 'Pune', lat: 18.5583, lng: 73.8075, progress: 100 },
  ];
  const projects: any[] = [];
  const sites: any[] = [];
  for (const [i, p] of projectSpecs.entries()) {
    const status = p.progress === 100 ? 'completed' : p.progress === 0 ? 'planning' : 'active';
    const ms = [['Foundation complete', 0.2], ['Structure complete', 0.55], ['Services and finishes', 0.85], ['Handover', 1]] as const;
    const project = await add('admin', 'projects', {
      name: p.name, type: p.type, status, priority: i === 2 ? 'critical' : 'high', client: clients[p.client]._id, manager: uid(p.manager), team: p.team.map(uid), startDate: d(p.start), endDate: d(p.end), contractValue: p.contractValue, estimatedCost: p.estimatedCost, builtUpArea: p.builtUpArea,
      address: 'Survey No. 42', city: p.city, state: 'Maharashtra', latitude: p.lat, longitude: p.lng, progress: p.progress, description: `${p.name} for ${clients[p.client].name}.`,
      milestones: ms.map(([title, f]) => ({ title, dueDate: d(Math.round(p.start + (p.end - p.start) * f)), status: p.progress / 100 >= f ? 'completed' : p.progress / 100 >= f - 0.3 && p.progress ? 'in_progress' : 'pending' })),
    });
    if (status === 'completed') await Project.updateOne({ _id: project._id }, { actualEndDate: d(p.end + 12) });
    projects.push(project);
    sites.push(await add('admin', 'sites', { name: `${p.name} – Main site`, project: project._id, supervisor: i === 0 ? uid('supervisor') : undefined, address: 'Survey No. 42', city: p.city, latitude: p.lat, longitude: p.lng, geofenceRadiusM: 250, area: p.builtUpArea * 1.4, startDate: d(p.start), permitNumber: `PMC/BP/${2400 + i}`, permitExpiry: d(i === 1 ? 21 : 240), status: status === 'completed' ? 'closed' : 'active' }));
  }
  const store = await add('admin', 'sites', { name: 'Riverside – Tower 2 yard', project: projects[0]._id, city: 'Pune', latitude: 18.5685, longitude: 73.7799 });

  const suppliers: any[] = [];
  for (const [name, category] of [['Deccan Cement Depot', 'cement'], ['Bhavani Steel Traders', 'steel'], ['Mula Aggregates', 'aggregates'], ['Lumen Electricals', 'electrical']] as const)
    suppliers.push(await add('admin', 'suppliers', { name, category, contactPerson: 'Sales desk', email: `sales@${name.split(' ')[0]!.toLowerCase()}.example`, phone: '+91 00 0000 2000', city: 'Pune', state: 'Maharashtra', paymentTermsDays: 30, rating: 4 }));
  const contractors: any[] = [];
  for (const [name, trade, exp] of [['Shree Civil Works', 'civil', 400], ['Prakash Electricals', 'electrical', 18], ['Omkar Plumbing Services', 'plumbing', 200]] as const)
    contractors.push(await add('admin', 'contractors', { name, trade, contactPerson: 'Site office', phone: '+91 00000 20000', email: `office@${name.split(' ')[0]!.toLowerCase()}.example`, licenseNumber: `LIC-${trade.toUpperCase()}-88`, licenseExpiry: d(exp), insuranceExpiry: d(300), city: 'Pune', rating: 4 }));

  const materials: any[] = [];
  for (const [name, category, unit, rate, reorder, qty, lead, sup] of [['OPC 53 cement', 'cement', 'bag', 385, 300, 600, 5, 0], ['TMT bar 12 mm', 'steel', 'tonne', 58_500, 8, 20, 10, 1], ['River sand', 'aggregates', 'cum', 2_100, 40, 80, 4, 2], ['20 mm aggregate', 'aggregates', 'cum', 1_450, 40, 100, 4, 2], ['AAC block 200 mm', 'bricks_blocks', 'nos', 62, 1500, 4000, 7, 2], ['FR copper wire 2.5 sqmm', 'electrical', 'rm', 34, 800, 2000, 6, 3]] as const)
    materials.push(await add('admin', 'materials', { name, category, unit, standardRate: rate, reorderLevel: reorder, reorderQty: qty, leadTimeDays: lead, preferredSupplier: suppliers[sup]._id }));

  // Buy stock through the full purchase workflow, then consume it.
  const purchase = async (pi: number, sup: number, items: [number, number, number?][], ordered: number, expected: number, receivedOn: number | null, share = 1) => {
    const who = projectSpecs[pi]!.team.includes('engineer') ? 'engineer' : 'engineer2';
    const po = await add(who, 'purchases', { supplier: suppliers[sup]._id, project: projects[pi]._id, site: sites[pi]._id, orderDate: d(ordered), expectedDate: d(expected), items: items.map(([m, quantity, rate]) => ({ material: materials[m]._id, description: materials[m].name, quantity, unit: materials[m].unit, rate: rate ?? materials[m].standardRate, taxRate: 18 })) });
    await go(who, 'purchases', po, 'submit');
    await go(projectSpecs[pi]!.manager, 'purchases', po, 'approve');
    await go(projectSpecs[pi]!.manager, 'purchases', po, 'order');
    if (receivedOn !== null) await inTransaction(async () => {
      const doc = await svc.load(resourceByKey('purchases'), as('admin'), idOf(po));
      await receiveOrder(doc, as(who), doc.items.map((i: any) => ({ itemId: idOf(i), quantity: Math.floor(i.quantity * share) })));
      doc.orderDate = d(ordered);
      if (doc.receivedDate) doc.receivedDate = d(receivedOn);
      await doc.save();
    });
    return po;
  };
  const po1 = await purchase(0, 0, [[0, 1800]], -75, -68, -69);
  await purchase(0, 1, [[1, 42]], -72, -60, -61);
  await purchase(0, 2, [[2, 260], [3, 320], [4, 9000]], -70, -64, -58);
  const po2 = await purchase(1, 1, [[1, 60, 57_900]], -60, -48, -49);
  await purchase(1, 0, [[0, 2200]], -58, -52, -53);
  await purchase(2, 0, [[0, 700], [2, 90]], -40, -33, -33);
  await purchase(1, 3, [[5, 6000]], -9, -2, null);
  await purchase(0, 0, [[0, 900]], -6, 4, 0, 0.4);
  for (const [pi, mi, per] of [[0, 0, 210], [0, 1, 4.2], [0, 2, 25], [0, 3, 32], [0, 4, 780], [1, 0, 165], [1, 1, 3.6], [2, 0, 62], [2, 2, 7]] as const)
    for (let w = 7; w >= 0; w--) await add('admin', 'stock-movements', { type: 'consumption', material: materials[mi]._id, site: sites[pi]._id, quantity: Math.round(per * (0.82 + ((w * 7 + mi * 3) % 5) * 0.08) * 10) / 10, date: d(-w * 7 - 1), reference: 'Weekly issue' });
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
  for (const [pi, scale] of [[0, 1], [1, 1.35], [2, 0.82]] as const)
    for (let m = 5; m >= 0; m--) for (const [category, title, amt] of [['labour', 'Labour payroll', 1_650_000], ['equipment', 'Crane and mixer hire', 420_000], ['overheads', 'Site office and utilities', 180_000], ['subcontract', 'Shuttering gang bill', 780_000]] as const) {
      const ex = await add('accounts', 'expenses', { title: `${title} – ${d(-m * 30 - 4).toISOString().slice(0, 7)}`, project: projects[pi]._id, category, date: d(-m * 30 - 4), amount: Math.round(amt * scale * (0.86 + ((m * 3 + pi) % 4) * 0.07)), paymentMethod: 'bank_transfer', reference: `UTR${9000 + m}` });
      await go('accounts', 'expenses', ex, 'submit');
      await go('admin', 'expenses', ex, 'approve');
    }
  const old = await add('accounts', 'expenses', { title: 'Aundh – consolidated construction cost', project: projects[4]._id, category: 'other', date: d(-200), amount: 40_100_000, notes: 'Migrated closing balance' });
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
  await bill(0, 'RA bill 1: mobilisation and excavation', 7_800_000, -170, 1); await bill(0, 'RA bill 2: foundation', 9_600_000, -112, 1); await bill(0, 'RA bill 3: columns and slabs to level 3', 10_400_000, -48, 0.6); await bill(0, 'RA bill 4: slabs level 4 and 5', 6_900_000, -10, 0);
  await bill(1, 'RA bill 1: piling and raft', 16_500_000, -118, 1); await bill(1, 'RA bill 2: basement structure', 18_200_000, -55, 0.5); await bill(2, 'RA bill 1: abutments', 9_100_000, -200, 1); await bill(2, 'RA bill 2: pier caps', 8_400_000, -96, 0); await bill(4, 'Final bill: Aundh Row Houses', 11_200_000, -180, 1);
  for (const [po, sup, pi, amount, paid] of [[po1, 0, 0, 1800 * 385, 1], [po2, 1, 1, 60 * 57_900, 0]] as const) {
    const inv = await add('accounts', 'invoices', { type: 'payable', supplier: suppliers[sup]._id, project: projects[pi]._id, purchaseOrder: po._id, category: 'materials', vendorInvoiceNo: `V-${1200 + sup}`, issueDate: d(-45), dueDate: d(-15), items: [{ description: 'Material supply', quantity: 1, unit: 'lump_sum', rate: amount, taxRate: 18 }] });
    await go('accounts', 'invoices', inv, 'issue');
    if (paid) await add('accounts', 'payments', { invoice: inv._id, amount: inv.total, date: d(-20), method: 'bank_transfer', reference: 'NEFT-PAY-81' });
  }

  // Tendering
  const tender = await add('pm', 'tenders', { title: 'Electrical works: Riverside Residences', project: projects[0]._id, type: 'selective', vendorType: 'contractor', estimatedValue: 5_200_000, securityDeposit: 100_000, submissionDeadline: d(9), scope: 'Supply, installation and testing of internal electrical works for 48 apartments, common areas and pump room.' });
  await go('pm', 'tenders', tender, 'publish');
  for (const [c, rate] of [[1, 104_000], [0, 111_500]] as const) {
    const q = await add('pm', 'quotations', { title: `Electrical works offer: ${contractors[c].name}`, tender: tender._id, project: projects[0]._id, vendorType: 'contractor', contractor: contractors[c]._id, validUntil: d(45), deliveryDays: 120 - c * 10, items: [{ description: 'Internal electrical works per apartment', quantity: 48, unit: 'nos', rate, taxRate: 18 }] });
    await go('pm', 'quotations', q, 'submit');
  }
  const wo = await add('pm', 'work-orders', { title: 'RCC frame, levels 4 to 7', project: projects[0]._id, site: sites[0]._id, contractor: contractors[0]._id, startDate: d(-20), endDate: d(55), items: [{ description: 'Shuttering and concreting', quantity: 1450, unit: 'sqm', rate: 1_180, taxRate: 18 }] });
  await go('pm', 'work-orders', wo, 'submit'); await go('admin', 'work-orders', wo, 'approve'); await go('pm', 'work-orders', wo, 'start');
  const wo2 = await add('pm2', 'work-orders', { title: 'Bridge deck waterproofing', project: projects[2]._id, site: sites[2]._id, contractor: contractors[2]._id, startDate: d(6), endDate: d(24), items: [{ description: 'Membrane waterproofing', quantity: 1100, unit: 'sqm', rate: 640, taxRate: 18 }] });
  await go('pm2', 'work-orders', wo2, 'submit');

  // People on site
  for (const [name, designation, department, user, pi] of [['Kabir Shaikh', 'Site Engineer', 'engineering', 'engineer', 0], ['Sneha Patil', 'Site Engineer', 'engineering', 'engineer2', 1], ['Dinesh Pawar', 'Site Supervisor', 'site_operations', 'supervisor', 0], ['Farhan Qureshi', 'Finance Manager', 'finance', 'accounts', null], ['Leela Fernandes', 'Procurement Officer', 'procurement', null, null], ['Vikas Thorat', 'Safety Officer', 'safety', null, 0]] as const)
    await add('admin', 'employees', { name, designation, department, joiningDate: d(-700), salary: 62_000, project: pi === null ? undefined : projects[pi]._id, user: user ? uid(user) : undefined, email: `${name.split(' ')[0]!.toLowerCase()}@sahyadri.example`, phone: '+91 00000 30000' });
  const workers: any[][] = [[], [], []];
  for (const [i, name] of ['Ramesh Yadav', 'Suresh Kale', 'Imran Ansari', 'Ganesh More', 'Bablu Prasad', 'Mohan Lal', 'Santosh Jadhav', 'Raju Bind', 'Pintu Sahani', 'Kishor Mane', 'Anil Gaikwad', 'Javed Khan', 'Deepak Rathod', 'Vijay Chavan', 'Sunil Bhil', 'Manoj Ram'].entries()) {
    const pi = i < 8 ? 0 : i < 13 ? 1 : 2;
    workers[pi]!.push(await add('admin', 'labour', { name, trade: ['masonry', 'carpentry', 'steel', 'general'][i % 4], skillLevel: ['skilled', 'semi_skilled', 'skilled', 'unskilled'][i % 4], dailyWage: [950, 850, 1000, 650][i % 4], contractor: contractors[0]._id, project: projects[pi]._id, site: sites[pi]._id, joiningDate: d(-120) }));
  }
  for (let day = 13; day >= 0; day--) for (let pi = 0; pi < 3; pi++)
    await markMuster(as('admin'), { site: idOf(sites[pi]), date: d(-day), entries: workers[pi]!.map((w, i) => ({ labour: idOf(w), status: (i * 5 + day * 3) % 11 === 0 ? 'absent' : (i + day) % 13 === 0 ? 'half_day' : 'present', overtimeHours: (i + day) % 6 === 0 ? 2 : 0 })) });
  await add('admin', 'architects', { name: 'Tara Menon', firm: 'Menon Studio', specialization: 'building', licenseNumber: 'CA/2009/44120', licenseExpiry: d(500), projects: [projects[0]._id, projects[1]._id], user: uid('architect'), email: 'tara@menonstudio.example' });
  await add('admin', 'engineers', { name: 'Hemant Kulkarni', discipline: 'structural', licenseNumber: 'SE-1182', licenseExpiry: d(320), experienceYears: 21, projects: [projects[0]._id, projects[2]._id], email: 'hemant@struct.example' });

  // Execution
  const act: Record<string, any> = {};
  for (const [k, wbs, name, s, e, progress, deps, ms] of [['a', '1.1', 'Mobilisation and excavation', -210, -170, 100, [], false], ['b', '1.2', 'Foundation and plinth', -169, -115, 100, ['a'], false], ['c', '2.1', 'RCC frame levels 1 to 3', -114, -50, 100, ['b'], false], ['d', '2.2', 'RCC frame levels 4 to 7', -49, 25, 58, ['c'], false], ['e', '2.3', 'Structure topped out', 26, 26, 0, ['d'], true], ['f', '3.1', 'Blockwork', -20, 60, 22, ['c'], false], ['g', '3.2', 'Electrical rough-in', 27, 95, 0, ['d'], false], ['h', '3.3', 'Plumbing rough-in', 27, 85, 0, ['d'], false], ['i', '4.1', 'Plaster and finishes', 96, 190, 0, ['f', 'g', 'h'], false], ['j', '4.2', 'Testing and handover', 191, 220, 0, ['i'], false]] as [string, string, string, number, number, number, string[], boolean][])
    act[k] = await add('pm', 'schedule', { name, wbs, project: projects[0]._id, startDate: d(s), endDate: d(e), progress, isMilestone: ms, dependencies: deps.map((x) => act[x]._id), assignee: uid('engineer') });
  for (const [title, pi, who, status, priority, due] of [['Cast level 5 slab', 0, 'engineer', 'in_progress', 'critical', 2], ['Check rebar for level 5', 0, 'engineer', 'review', 'high', 0], ['Submit cube test results', 0, 'engineer', 'todo', 'high', -3], ['Update shaft opening drawings', 0, 'architect', 'in_progress', 'medium', 5], ['Fix edge protection on level 4', 0, 'supervisor', 'todo', 'critical', -1], ['Order AAC blocks for level 3', 0, 'engineer', 'done', 'medium', -8], ['Confirm lift pit levels', 0, 'engineer', 'blocked', 'high', 4], ['Basement waterproofing test', 1, 'engineer2', 'in_progress', 'high', 3], ['Finalise façade mock-up', 1, 'architect', 'todo', 'medium', 12], ['Close snag list for raft', 1, 'engineer2', 'done', 'low', -15], ['Launch girder inspection', 2, 'engineer2', 'todo', 'critical', -6], ['Bearing pad alignment', 2, 'engineer2', 'in_progress', 'high', -2], ['Prepare deck concrete pour plan', 2, 'pm2', 'todo', 'high', 1]] as [string, number, string, string, string, number][])
    await add('admin', 'tasks', { title, project: projects[pi]._id, assignee: uid(who), status, priority, startDate: d(due - 6), dueDate: d(due), checklist: status === 'in_progress' ? [{ text: 'Method statement approved', done: true }, { text: 'Material available', done: true }, { text: 'Area handed over', done: false }] : [] });
  for (const [day, progress, weather, text] of [[3, 37, 'clear', 'Completed column reinforcement on level 5. Blockwork continued on level 2.'], [2, 37.5, 'cloudy', 'Slab shuttering 70% complete. Electrical conduits started in bays A to C.'], [1, 38, 'clear', 'Slab shuttering completed. Rebar laying in progress, inspection requested.']] as const) {
    const r = await add('engineer', 'daily-reports', { project: projects[0]._id, site: sites[0]._id, date: d(-day), weather, temperature: 29, workSummary: text, progress, labourCount: 7, workItems: [{ activity: 'Slab shuttering', quantity: 120, unit: 'sqm', location: 'Level 5' }] });
    await go('engineer', 'daily-reports', r, 'submit');
    if (day > 1) await go('pm', 'daily-reports', r, 'approve');
  }
  await add('engineer2', 'daily-reports', { project: projects[1]._id, site: sites[1]._id, date: d(-1), weather: 'rain', delayHours: 3, workSummary: 'Rain stopped external work for three hours. Basement wall curing continued.', progress: 31, labourCount: 5, issues: 'Water logging near ramp.' });

  // Equipment, quality, safety, engagement
  const kit: any[] = [];
  for (const [name, category, pi, status, last, rate] of [['Tower crane TC-1', 'lifting', 0, 'in_use', -88, 2_400], ['Concrete mixer 10/7', 'concreting', 0, 'in_use', -40, 350], ['Excavator EX200', 'earthmoving', 1, 'in_use', -97, 1_900], ['DG set 125 kVA', 'power', 2, 'in_use', -20, 900], ['Passenger hoist', 'lifting', null, 'available', -60, 800]] as const)
    kit.push(await add('admin', 'equipment', { name, category, status, make: 'ACE', modelNumber: 'Series 2', serialNumber: `SN-${4400 + kit.length}`, ownership: 'owned', project: pi === null ? undefined : projects[pi]._id, site: pi === null ? undefined : sites[pi]._id, purchaseDate: d(-900), purchaseCost: 2_800_000, hourlyRate: rate, meterHours: 3_200, serviceIntervalDays: 90, lastServiceDate: d(last) }));
  for (const [e, type, title, when, cost, done] of [[1, 'breakdown', 'Drum gearbox failure', -120, 18_000, true], [1, 'breakdown', 'Motor burnout', -62, 24_500, true], [0, 'preventive', 'Quarterly crane service', 2, 35_000, false]] as const) {
    const m = await add('admin', 'maintenance', { equipment: kit[e]._id, type, title, scheduledDate: d(when), cost, vendor: 'ACE Service', downtimeHours: done ? 16 : 0 });
    if (done) { await go('admin', 'maintenance', m, 'complete'); }
  }
  await svc.update(resourceByKey('equipment'), as('admin'), idOf(kit[1]), { lastServiceDate: d(-40) });
  const q1 = await add('engineer', 'quality', { title: 'Level 4 slab pre-pour check', project: projects[0]._id, site: sites[0]._id, type: 'concrete', inspector: uid('engineer'), scheduledDate: d(-24), checklist: [{ item: 'Cover blocks placed at 1 m grid', result: 'pass' }, { item: 'Shuttering level and plumb', result: 'pass' }, { item: 'Conduits fixed', result: 'na' }] });
  await go('engineer', 'quality', q1, 'pass');
  const q2 = await add('engineer2', 'quality', { title: 'Pier cap bearing seats', project: projects[2]._id, site: sites[2]._id, type: 'concrete', inspector: uid('engineer2'), scheduledDate: d(-5), checklist: [{ item: 'Seat level within 2 mm', result: 'fail', remarks: '6 mm high at P3' }, { item: 'Surface finish', result: 'pass' }] });
  await go('engineer2', 'quality', q2, 'fail', 'Seat at P3 is 6 mm high. Grind and recheck.');
  await add('engineer', 'quality', { title: 'Level 5 rebar inspection', project: projects[0]._id, site: sites[0]._id, type: 'steel', inspector: uid('engineer'), scheduledDate: d(0), checklist: ['Bar diameter and spacing', 'Lap length', 'Cover'].map((item) => ({ item })) });
  await add('supervisor', 'safety', { title: 'Missing edge protection on level 4', type: 'hazard', severity: 'high', project: projects[0]._id, site: sites[0]._id, occurredAt: d(-1), description: 'Guard rail removed on the east side for material loading and not put back.', assignee: uid('supervisor'), dueDate: d(1) });
  await add('engineer2', 'safety', { title: 'Weekly toolbox talk: working at height', type: 'toolbox_talk', severity: 'low', project: projects[1]._id, site: sites[1]._id, occurredAt: d(-4), description: 'Covered harness inspection and anchor points. 24 attendees.' });
  const complaint = await add('client', 'complaints', { subject: 'Seepage mark in sample flat', project: projects[0]._id, category: 'quality', priority: 'high', description: 'A damp patch is visible on the bathroom ceiling of sample flat 302.' });
  await go('pm', 'complaints', complaint, 'start');
  await add('engineer', 'support', { subject: 'Cannot see Block B in my project list', category: 'access', priority: 'medium', description: 'I am covering for Sneha next week and need access to the tech park project.' });
  await add('pm', 'calendar', { title: 'Weekly site review: Riverside', type: 'meeting', start: new Date(d(1).getTime() + 4.5 * 3_600_000), end: new Date(d(1).getTime() + 5.5 * 3_600_000), project: projects[0]._id, location: 'Site office', attendees: [uid('engineer'), uid('supervisor'), uid('architect')] });
  await add('pm', 'calendar', { title: 'Steel delivery', type: 'delivery', start: new Date(d(4).getTime() + 3 * 3_600_000), end: new Date(d(4).getTime() + 5 * 3_600_000), project: projects[0]._id, attendees: [uid('engineer')] });
  await add('pm2', 'calendar', { title: 'Municipal inspection of piers', type: 'inspection', start: new Date(d(6).getTime() + 5 * 3_600_000), end: new Date(d(6).getTime() + 7 * 3_600_000), project: projects[2]._id, attendees: [uid('engineer2')] });
  const channel: any = await createChannel(as('pm'), { name: 'Riverside site team', kind: 'group', project: idOf(projects[0]), members: ['engineer', 'supervisor', 'architect'].map(uid) });
  await sendMessage(as('engineer'), idOf(channel), 'Level 5 rebar is ready for checking from 3 pm.');
  await sendMessage(as('pm'), idOf(channel), 'Good. Tara, can you confirm the shaft opening sizes before we close the shuttering?');
  await sendMessage(as('architect'), idOf(channel), 'Revised opening is 1200 x 1500. Drawing goes out today.');
  return { emails: Object.values(actors).map((a) => a.email) };
}
