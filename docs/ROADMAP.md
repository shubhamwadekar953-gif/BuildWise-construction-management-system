# Roadmap and assumptions

## Status

| Phase | Content | Status |
| --- | --- | --- |
| 1. Foundation | Sessions, roles, tenants, audit log, form and table engine, design system | Built |
| 2. Operations | Projects, sites, planning, tasks, daily reports, people, attendance | Built |
| 3. Supply and finance | Materials, stock, orders, equipment, budgets, invoices, payments, tenders | Built |
| 4. Compliance and service | Documents, drawings, quality, safety, complaints, support | Built |
| 5. Collaboration and analysis | Dashboards, reports, insights, approvals, notifications, chat, calendar | Built |
| 6. Photos and mobile | Project galleries, before and now, installable app for phones | Built. Not yet tried on real phones |
| 7. Deployment | Container files, CI, installation, health checks, backups | Prepared. The containers have not run yet: install [staging](DEPLOYMENT.md) next |
| 8. Pilot | One real project, real volumes, load test, backup and restore drill | Next |
| 9. Extensions | See below | Later |

The brief names 1,000+ components as a long-term target. The application has far fewer, on purpose: shared engines replace copied screens. Growth should come from new business functions.

## Business assumptions to confirm

Changing these later affects reported numbers, so check them with your accountant.

1. **Actual cost** is approved expenses plus issued vendor invoices, including tax.
2. **Committed cost** is approved orders and work orders minus what has been invoiced against them.
3. **Expenses** are direct costs without a vendor invoice. Recording the same cost in both places counts it twice.
4. **Wages from attendance** are reported separately and are not part of actual cost. Record paid wages as an expense.
5. **Overtime** is paid at 1.5 times, on an eight-hour day.
6. A project has one approved budget. Approving a new one replaces it.
7. Stock is valued at the moving average rate.
8. The default currency is INR. Changing the currency does not convert existing amounts.
9. A check-in outside the site radius is recorded and flagged, not refused.

## Advanced features

### Built, without outside services

These are statistics on your own records, and each result shows its basis. They improve as history grows and are weak on a new installation.

| Feature | Method |
| --- | --- |
| Delay prediction | Progress against plan, cost performance, overdue tasks |
| Material forecasting | Average use over 60 days, lead time and reorder level |
| Maintenance prediction | Service interval and average time between breakdowns |
| Cost estimation | Cost per square metre of your completed projects of the same type |
| Vendor performance | On-time delivery and spend |
| Geolocation attendance | Browser location against the site radius. A phone can fake its location, so treat it as a deterrent |
| QR labels | For materials and equipment; scanning opens the record |
| Approvals, smart alerts, live updates | Workflows, daily reminders, sockets |

### Practical next, with an outside service

| Feature | Needs | Note |
| --- | --- | --- |
| Reading vendor invoices | OCR or a document AI service | High value. A person should confirm every amount |
| Messages by SMS or WhatsApp | Messaging provider, approved templates | Useful for site staff without e-mail |
| Online client payments | Payment gateway | Needs reconciliation and refund rules |
| Accounting export | Tally, Zoho Books or similar | Agree the chart of accounts first |
| Drafting reports and plans with AI | Language model API | Draft only. Decide which data may leave the company |

### Later versions

| Feature | Why not yet |
| --- | --- |
| Progress from site photos | Needs thousands of labelled photos and fixed camera positions |
| Learned cost and delay models | Needs dozens of completed projects to beat the current formulas |
| Working offline | The app opens without a connection, but saving needs conflict handling, best designed after the pilot |
| Google Play and App Store | Needs a public HTTPS address, store accounts and signing keys. Google Play can wrap the installed app; Apple usually expects more than a wrapped website |
| Push notifications on the phone | Needs a push service and consent. Alerts now appear while the app is open, and by e-mail |
| BIM viewer | Large effort. Useful only if your designers deliver models |

## Technical follow-ups

- **Angular 14 no longer gets security updates.** The brief requires it, so it stays, but plan a step-by-step upgrade.
- Several API servers need a Socket.IO Redis adapter, a shared rate-limit store and a single job runner.
- Virus scanning for uploads is not included.
- Two-factor login and single sign-on are not included.
