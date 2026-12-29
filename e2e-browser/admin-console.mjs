import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE ?? 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/admin-shots';
mkdirSync(SHOTS, { recursive: true });

const problems = [];
let passed = 0;
const ok = (cond, label) => {
  if (cond) { passed++; console.log('PASS', label); }
  else { problems.push(label); console.log('FAIL', label); }
  return cond;
};
const shot = async (page, name) => { await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const clearToasts = async (page) => {
  for (let i = 0; i < 4; i++) {
    const close = page.locator('.toast-close');
    if (await close.count() === 0) break;
    await close.first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(200);
  }
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function login(page, email, password, nextPassword) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button.submit');
  await page.waitForTimeout(1800);
  if (nextPassword && /change-password/.test(page.url())) {
    ok(true, 'a temporary password lands on the forced change screen');
    await shot(page, '00-forced-change');
    await page.fill('#current', password);
    await page.fill('#next', nextPassword);
    await page.click('[data-testid=change-password-submit]');
  }
  await page.waitForSelector('.bottom-nav', { timeout: 20000 });
}

const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await desktop.newPage();
page.on('pageerror', (e) => ok(false, `page error: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/tile|ERR_|Failed to load resource|stomp|ws|sockjs/i.test(m.text())) console.log('CONSOLE', m.text().slice(0, 200)); });

await login(page, 'ops@ryde.local', 'RydeAdmin!2026', 'Ryde-Ops-2026!');
await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 20000 });
ok(await page.locator('text=Operations').first().isVisible(), 'admin console header renders');
await shot(page, '01-overview-desktop');

await page.click('[data-testid=admin-tab-rides]');
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
const rows = await page.locator('[data-testid=rides-list] a.row').count();
ok(rows >= 6, `ride list shows the seeded rides (${rows})`);
await shot(page, '02-rides-desktop');

await page.click('[data-testid=filter-IN_PROGRESS]');
await page.waitForTimeout(700);
const statuses = await page.locator('[data-testid=rides-list] .pill').allInnerTexts();
ok(statuses.length > 0 && statuses.every((s) => /In progress|جارية/.test(s)), 'status filter narrows the list');
await shot(page, '03-rides-filtered');

await page.click('[data-testid=filter-all]');
await page.waitForTimeout(500);

const stuckRow = page.locator('[data-testid=rides-list] a.row', { hasText: 'In progress' }).first();
await stuckRow.click();
await page.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
ok(await page.locator('[data-testid=ride-timeline] li').count() >= 3, 'ride detail shows the status timeline');
const pickupCoords = await page.locator('[data-testid=ride-pickup-coords]').innerText();
ok(/^30\.3125, 31\.3176$/.test(pickupCoords.trim()), `pickup coordinates read lat, lon in order (${pickupCoords})`);
const dropLabel = await page.locator('[data-testid=ride-dropoff-label]').innerText();
ok(!/^[\d.,\s]+$/.test(dropLabel.trim()), `the destination is never a bare coordinate (${dropLabel})`);
await page.waitForSelector('[data-testid=ride-dropoff-label] .addr', { timeout: 15000 });
const englishAddress = await page.locator('[data-testid=ride-dropoff-label] .addr').innerText();
ok(!/[\u0600-\u06FF]/.test(englishAddress), `the English screen asks for an English address (${englishAddress})`);
ok(await page.locator('[data-testid=address-tag-ar]').count() === 0, 'a translated address needs no language marker');
const addressDir = await page.locator('[data-testid=ride-dropoff-label] .addr').getAttribute('dir');
ok(addressDir === 'ltr', `the English address renders left to right (${addressDir})`);
const riderCell = await page.locator('[data-testid=ride-rider]').innerText();
ok(!/id-\d/.test(riderCell), 'the rider row shows a contact, not an internal row id');
ok(await page.locator('[data-testid=ride-rider]').innerText().then((t) => t.includes('Mariam')), 'rider name resolves');
ok(await page.locator('[data-testid=ride-fare]').innerText().then((t) => t.length > 0), 'fare panel renders');
await shot(page, '04-detail-desktop');

await page.click('[data-testid=action-complete]');
await page.waitForSelector('[data-testid=action-sheet]', { timeout: 10000 });
ok(await page.locator('[data-testid=action-confirm]').isDisabled(), 'confirm is disabled until a reason is typed');
await page.fill('[data-testid=action-reason]', 'Passenger left, driver stayed on the trip');
await page.click('[data-testid=action-confirm]');
await page.waitForSelector('[data-testid=admin-action-done]', { timeout: 15000 });
await page.waitForTimeout(1200);
ok(await page.locator('[data-testid=ride-status]').innerText().then((t) => /Completed|مكتملة/.test(t)), 'force-complete closed the ride');
ok(!/IN_PROGRESS|COMPLETED|CANCELLED/.test(await page.locator('[data-testid=ride-status]').innerText()), 'the status chip reads as words, not the API value');
ok(await page.locator('text=Passenger left, driver stayed on the trip').first().isVisible(), 'the operator reason is in the audit trail on the ride');
await shot(page, '05-after-force-complete');

await page.goto(`${BASE}/admin/rides`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await page.locator('[data-testid=rides-list] a.row', { hasText: 'Accepted' }).first().click();
await page.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
await page.click('[data-testid=action-cancel]');
await page.fill('[data-testid=action-reason]', 'Rider called support to cancel');
await page.click('[data-testid=action-confirm]');
await page.waitForSelector('[data-testid=admin-action-done]', { timeout: 15000 });
await page.waitForTimeout(1000);
ok(await page.locator('[data-testid=ride-status]').innerText().then((t) => /Cancelled|ملغاة/.test(t)), 'force-cancel closed the ride');
const cancelSteps = await page.locator('[data-testid=ride-timeline] li').filter({ hasText: 'Rider called support to cancel' }).count();
ok(cancelSteps === 1, `an operator cancel is one timeline entry, not two (${cancelSteps})`);
await shot(page, '06-after-force-cancel');

await page.goto(`${BASE}/admin/rides`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await page.locator('[data-testid=rides-list] a.row', { hasText: 'In progress' }).first().click();
await page.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
await page.click('[data-testid=action-release]');
await page.fill('[data-testid=action-reason]', 'Driver stuck on ride after the app froze');
await page.click('[data-testid=action-confirm]');
await page.waitForSelector('[data-testid=release-notice]', { timeout: 15000 });
ok(await page.locator('[data-testid=release-notice] a').count() === 1, 'release reports the ride that still holds the driver');
await shot(page, '07-after-release');

await page.goto(`${BASE}/admin/rides`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await page.fill('[data-testid=filter-search]', 'ride-2-0f3a');
await page.click('[data-testid=filter-apply]');
await page.waitForTimeout(900);
ok(await page.locator('[data-testid=rides-list] a.row').count() === 1, 'search by ride id returns exactly that ride');
await page.click('[data-testid=filter-reset]');
await page.waitForTimeout(700);

await page.click('[data-testid=admin-tab-drivers]');
await page.waitForSelector('[data-testid=people-list]', { timeout: 15000 });
const driverRows = await page.locator('[data-testid=people-list] a.row').count();
ok(driverRows >= 3, `driver list shows the seeded drivers (${driverRows})`);
await shot(page, '14-drivers-desktop');
await page.locator('[data-testid=people-list] a.row').first().click();
await page.waitForSelector('[data-testid=account-name]', { timeout: 15000 });
ok(await page.locator('[data-testid=driver-profile]').count() === 1, 'driver detail shows the driver profile with vehicle');
await shot(page, '15-driver-detail');
await page.click('[data-testid=account-suspend]');
await page.waitForSelector('[data-testid=account-action-sheet]', { timeout: 10000 });
ok(await page.locator('[data-testid=account-action-confirm]').isDisabled(), 'suspend needs a reason before it fires');
await page.fill('[data-testid=account-action-reason]', 'Repeated no-shows, two riders complained');
await page.click('[data-testid=account-action-confirm]');
await page.waitForSelector('[data-testid=account-action-done]', { timeout: 15000 });
await page.waitForTimeout(1200);
ok(await page.locator('[data-testid=account-suspended]').count() === 1, 'the account shows as suspended after the action');
ok(await page.locator('text=Repeated no-shows, two riders complained').first().isVisible(), 'the suspension reason is in the account audit trail');
await shot(page, '16-driver-suspended');
await page.click('[data-testid=account-reinstate]');
await page.fill('[data-testid=account-action-reason]', 'Appeal accepted, back on the platform');
await page.click('[data-testid=account-action-confirm]');
await page.waitForTimeout(1500);
ok(await page.locator('[data-testid=account-suspended]').count() === 0, 'reinstating clears the suspension');

await page.click('[data-testid=admin-tab-riders]');
await page.waitForSelector('[data-testid=people-list]', { timeout: 15000 });
ok(await page.locator('[data-testid=people-list] a.row').count() >= 2, 'rider list shows the seeded riders');
await shot(page, '17-riders-desktop');

await page.click('[data-testid=admin-tab-money]');
await page.waitForSelector('[data-testid=money-commission]', { timeout: 15000 });
await page.waitForSelector('[data-testid=money-payouts]', { timeout: 15000 });
ok(await page.locator('[data-testid=money-commission-current]').innerText().then((t) => /20/.test(t)), 'the commission rate is read from a setting, not hard-coded');
const payoutRows = await page.locator('[data-testid=money-payouts] .payout').count();
ok(payoutRows === 4, `payouts list every driver with succeeded payments (${payoutRows - 1} drivers)`);
const netCell = await page.locator('[data-testid=money-payouts] .payout').nth(1).locator('.net').innerText();
ok(/EGP/.test(netCell), `the payout row shows the net amount (${netCell})`);
await clearToasts(page);
await shot(page, '22-money-desktop');
await page.click('[data-testid=theme-toggle]');
await page.waitForTimeout(700);
await shot(page, '27-money-dark');
await page.click('[data-testid=theme-toggle]');
await page.waitForTimeout(500);

await page.fill('[data-testid=money-commission-input]', '25');
await page.waitForTimeout(300);
ok(await page.locator('[data-testid=money-commission-save]').isDisabled(), 'a commission change needs a reason');
await page.fill('[data-testid=money-commission-reason]', 'Board decision for Q1, fuel costs went up');
await page.click('[data-testid=money-commission-save]');
await page.waitForTimeout(1500);
ok(await page.locator('[data-testid=money-commission-current]').innerText().then((t) => /25/.test(t)), 'the new commission rate sticks');
const commissionCell = await page.locator('[data-testid=money-payouts] .payout').nth(1).locator('.nums > span').nth(2).innerText();
ok(/32\.50/.test(commissionCell), `payout commission follows the new rate (${commissionCell})`);

await page.locator('[data-testid^=payout-mark-]').first().click();
await page.waitForSelector('[data-testid=payout-sheet]', { timeout: 10000 });
ok(await page.locator('[data-testid=payout-confirm]').isDisabled(), 'marking a payout paid needs a reason');
await page.fill('[data-testid=payout-reason]', 'Bank transfer sent, reference 88213');
await page.click('[data-testid=payout-confirm]');
await page.waitForTimeout(1500);
ok(await page.locator('[data-testid^=payout-paid-]').count() === 1, 'the payout shows as paid');
const paidBlock = await page.locator('[data-testid=money-payouts]').innerText();
ok(paidBlock.includes('ops@ryde.local'), 'the payout records who marked it paid');
ok(/Bank transfer sent, reference 88213/.test(await page.locator('[data-testid=money-activity]').innerText()), 'the payout reason is in the money audit trail');
await clearToasts(page);
await shot(page, '23-money-marked');
await page.locator('.content').evaluate((el) => el.scrollTo(0, el.scrollHeight));
await page.waitForTimeout(500);
await shot(page, '23b-money-activity');
await page.locator('.content').evaluate((el) => el.scrollTo(0, 0));

await page.goto(`${BASE}/admin/rides/ride-2-0f3a`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
ok(await page.locator('[data-testid=ride-payment]').innerText().then((t) => /SUCCEEDED/.test(t)), 'the ride payment panel shows a succeeded payment');
const rideHeader = await page.locator('[data-testid=no-driver-held]').innerText();
const driverCell = await page.locator('[data-testid=ride-driver]').innerText();
ok(!/no driver|لا تحتفظ/.test(rideHeader), `the header does not claim the ride has no driver (${rideHeader})`);
ok(/Mostafa/.test(driverCell), 'the People card names the driver the ride had');
await page.click('[data-testid=ride-refund]');
await page.waitForSelector('[data-testid=refund-sheet]', { timeout: 10000 });
ok(await page.locator('[data-testid=refund-confirm]').isDisabled(), 'a refund needs a reason');
await page.fill('[data-testid=refund-reason]', 'Driver took a detour, rider refunded in full');
await page.click('[data-testid=refund-confirm]');
await page.waitForSelector('[data-testid=refund-done]', { timeout: 15000 });
await page.waitForTimeout(1200);
ok(await page.locator('[data-testid=ride-refunded]').count() === 1, 'the payment panel reports the refund');
ok(await page.locator('[data-testid=ride-payment]').innerText().then((t) => /REFUNDED/.test(t)), 'the payment status is REFUNDED');
ok(await page.locator('.content').innerText().then((t) => /Driver took a detour, rider refunded in full/.test(t)), 'the refund reason is in the audit trail on the ride');
await clearToasts(page);
await shot(page, '26-refund-desktop');

await page.goto(`${BASE}/admin/complaints`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=complaints-list]', { timeout: 15000 });
ok(await page.locator('[data-testid=complaints-list] .complaint').count() === 3, 'the complaint list shows the seeded complaints');
ok(await page.locator('.bottom-nav').count() === 0, 'the console carries no consumer tab bar');
await shot(page, '29-complaints-desktop');

await page.click('[data-testid=complaints-filter-OPEN]');
await page.waitForTimeout(800);
ok(await page.locator('[data-testid=complaints-list] .complaint').count() === 1, 'the status filter narrows the complaint list');
await page.locator('[data-testid=complaints-list] .complaint').first().click();
await page.waitForSelector('[data-testid=complaint-body]', { timeout: 10000 });
ok(/driver was on the phone/.test(await page.locator('[data-testid=complaint-body]').innerText()), 'the complaint detail shows what was reported');
ok(await page.locator('[data-testid=complaint-ride]').count() === 1, 'the complaint links back to its ride');
ok(await page.locator('[data-testid=complaint-rider]').innerText().then((t) => t.includes('Mariam')), 'the complaint names the rider');

await page.click('[data-testid=complaint-resolve]');
await page.waitForSelector('[data-testid=complaint-sheet]', { timeout: 10000 });
ok(await page.locator('[data-testid=complaint-sheet-confirm]').isDisabled(), 'closing a complaint needs the resolution in words');
await page.fill('[data-testid=complaint-resolution-input]', 'Called the driver, warned once. Rider given a 20 EGP voucher.');
await page.click('[data-testid=complaint-sheet-confirm]');
await page.waitForSelector('[data-testid=complaint-done]', { timeout: 15000 });
await page.waitForTimeout(1200);
ok(/Resolved/.test(await page.locator('[data-testid=complaint-status]').innerText()), 'the complaint reads as resolved');
ok(/Called the driver, warned once/.test(await page.locator('[data-testid=complaint-resolution]').innerText()), 'the resolution is on the complaint');
ok(/Complaint resolved/.test(await page.locator('[data-testid=complaint-audit]').innerText()), 'the resolution is in the complaint audit trail');
await clearToasts(page);
await shot(page, '30-complaint-resolved');

await page.click('[data-testid=complaints-all]');
await page.waitForTimeout(700);
await page.click('[data-testid=complaint-new]');
await page.waitForSelector('[data-testid=complaint-form]', { timeout: 10000 });
ok(await page.locator('[data-testid=complaint-form-save]').isDisabled(), 'logging a complaint needs the ride, the words and a reason');
await page.fill('[data-testid=complaint-form-ride]', 'ride-3-0f3a');
await page.selectOption('[data-testid=complaint-form-category]', 'FARE');
await page.fill('[data-testid=complaint-form-body]', 'Rider says the meter kept running after the drop-off.');
await page.fill('[data-testid=complaint-form-reason]', 'Rider called support at 21:40');
await page.click('[data-testid=complaint-form-save]');
await page.waitForSelector('[data-testid=complaint-logged]', { timeout: 15000 });
await page.waitForTimeout(1200);
ok(await page.locator('[data-testid=complaints-list] .complaint').count() === 4, 'the logged complaint joins the list');
await clearToasts(page);
await shot(page, '31-complaint-logged');

await page.goto(`${BASE}/admin/audit`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=audit-list]', { timeout: 15000 });
const auditLines = await page.locator('[data-testid=audit-list] .audit-line').count();
ok(auditLines >= 6, `the audit page merges the operator actions from every area (${auditLines} entries)`);
const areas = await page.locator('[data-testid=audit-list] .svc').allInnerTexts();
ok(new Set(areas).size >= 2, `entries come from more than one area (${[...new Set(areas)].join(', ')})`);
ok(/can be edited or deleted/.test(await page.locator('[data-testid=audit-immutable]').innerText()), 'the page says the trail cannot be edited');
await shot(page, '35-audit-desktop');

await page.click('[data-testid=audit-service-MONEY]');
await page.waitForTimeout(700);
const moneyAreas = await page.locator('[data-testid=audit-list] .svc').allInnerTexts();
ok(moneyAreas.length > 0 && moneyAreas.every((t) => /Money/.test(t)), 'the area filter narrows the trail to money actions');
await page.click('[data-testid=audit-service-all]');
await page.waitForTimeout(400);
await page.fill('[data-testid=audit-search]', 'refund');
await page.waitForTimeout(700);
const refundLines = await page.locator('[data-testid=audit-list] .audit-line').count();
ok(refundLines >= 1 && refundLines < auditLines, `searching the trail narrows it (${refundLines})`);
await shot(page, '36-audit-filtered');

await page.click('[data-testid=admin-tab-rides]');
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await page.click('[data-testid=lang-toggle]');
await page.waitForTimeout(900);
ok(await page.evaluate(() => document.documentElement.getAttribute('dir')) === 'rtl', 'Arabic switches the console to RTL');
const arabicList = await page.locator('[data-testid=rides-list]').innerText();
ok(!/No driver yet|Previous|Next|Apply|Reset/.test(arabicList), 'no English labels left in the Arabic ride list');
await shot(page, '08-rides-arabic');
await page.locator('[data-testid=rides-list] a.row').first().click();
await page.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
const arabicDetail = await page.locator('.content').innerText();
ok(!/Pickup|Drop-off|Rider|Driver|Fare|Payment|Timeline|RIDER|DRIVER|ADMIN|Unnamed/.test(arabicDetail), 'no English labels left on the Arabic ride detail');
const arabicPickupCoords = await page.locator('[data-testid=ride-pickup-coords]').innerText();
ok(/^30\.3125, 31\.3176$/.test(arabicPickupCoords.trim()), 'coordinates keep lat, lon order in Arabic');
ok(/الراكب|السائق/.test(arabicDetail), 'timeline actors are translated in Arabic');
const arabicAddress = await page.locator('[data-testid=ride-dropoff-label] .addr').innerText();
ok(/[\u0600-\u06FF]/.test(arabicAddress), `the Arabic screen shows the Arabic address (${arabicAddress})`);
ok(await page.locator('[data-testid=address-tag-ar]').count() === 0, 'an Arabic address needs no tag on the Arabic screen');
ok(arabicDetail.includes('الالتقاط'), 'Arabic ride detail shows the Arabic route labels');
await shot(page, '08b-detail-arabic');
await page.goBack();
await page.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await page.click('[data-testid=admin-tab-drivers]');
await page.waitForSelector('[data-testid=people-list]', { timeout: 15000 });
const arabicPeople = await page.locator('[data-testid=people-list]').innerText();
ok(!/Search people|Suspended|Apply/.test(arabicPeople), 'no English labels left in the Arabic driver list');
await shot(page, '18-drivers-arabic');
await page.locator('[data-testid=people-list] a.row').first().click();
await page.waitForSelector('[data-testid=account-name]', { timeout: 15000 });
const arabicAccount = await page.locator('.content').innerText();
ok(!/Online state|Trips|Licence|Vehicle|Suspend|Reinstate|Rating|Joined/.test(arabicAccount), 'no English labels left on the Arabic account screen');
ok(/ملف السائق|الحساب/.test(arabicAccount), 'the Arabic account screen shows its Arabic sections');
await shot(page, '19-driver-detail-arabic');
await page.goto(`${BASE}/admin/money`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=money-payouts]', { timeout: 15000 });
const arabicMoney = await page.locator('.content').innerText();
ok(!/Mark paid|Net to driver|Money activity|Current rate|Save rate|No succeeded payments|Driver payouts/.test(arabicMoney), 'no English labels left on the Arabic money screen');
ok(/العمولة|مستحقات السائقين/.test(arabicMoney), 'the Arabic money screen shows its Arabic sections');
ok(/—/.test(await page.locator('[data-testid=money-period]').innerText()), 'the chosen period is written out under the date fields');
const arabicDigits = (await page.locator('[data-testid=money-payouts]').innerText()) + (await page.locator('[data-testid=money-activity]').innerText());
ok(!/[\u0660-\u0669\u06F0-\u06F9]/.test(arabicDigits), 'the Arabic money rows use one numeral system (Latin digits, like the amounts)');
await clearToasts(page);
await shot(page, '24-money-arabic');
await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
const arabicOverview = await page.locator('.content').innerText();
ok(!/REQUESTED|ACCEPTED|IN_PROGRESS|COMPLETED|CANCELLED|EGP/.test(arabicOverview), 'the Arabic overview translates the status breakdown');
await shot(page, '32-overview-arabic');
await page.goto(`${BASE}/admin/complaints`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=complaints-list]', { timeout: 15000 });
const arabicComplaints = await page.locator('.content').innerText();
ok(!/Complaint|Resolve|Dismiss|Logged|Category|Resolution|Open|In review/.test(arabicComplaints), 'no English labels left on the Arabic complaints screen');
ok(/الشكاوى|الشكوى/.test(arabicComplaints), 'the Arabic complaints screen shows its Arabic sections');
await shot(page, '33-complaints-arabic');
await page.goto(`${BASE}/admin/audit`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=audit-list]', { timeout: 15000 });
const arabicAudit = await page.locator('.content').innerText();
ok(!/Action|Operator|Reason|Rides|People|Money|When|entries/.test(arabicAudit), 'no English labels left on the Arabic audit page');
await shot(page, '37-audit-arabic');
await page.click('[data-testid=lang-toggle]');
await page.waitForTimeout(600);
await page.click('[data-testid=theme-toggle]');
await page.waitForTimeout(600);
await shot(page, '09-rides-arabic-light');
await page.click('[data-testid=lang-toggle]');
await page.waitForTimeout(500);

const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const mp = await phone.newPage();
await login(mp, 'ops@ryde.local', 'Ryde-Ops-2026!');
await mp.goto(`${BASE}/admin/rides`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await shot(mp, '10-rides-phone');
await mp.locator('[data-testid=rides-list] a.row').first().click();
await mp.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
await shot(mp, '11-detail-phone');
await mp.goto(`${BASE}/admin/drivers`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=people-list]', { timeout: 15000 });
await shot(mp, '20-drivers-phone');
await mp.locator('[data-testid=people-list] a.row').first().click();
await mp.waitForSelector('[data-testid=account-name]', { timeout: 15000 });
await shot(mp, '21-driver-detail-phone');
await mp.goto(`${BASE}/admin/money`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=money-commission]', { timeout: 15000 });
await mp.waitForSelector('[data-testid=money-payouts]', { timeout: 15000 });
ok(await mp.locator('.bottom-nav').count() === 0, 'the console has no consumer tab bar on a phone either');
await mp.waitForTimeout(600);
const tabVisible = await mp.locator('[data-testid=admin-tab-money]').evaluate((el) => {
  const box = el.getBoundingClientRect();
  const nav = el.parentElement.getBoundingClientRect();
  return box.left >= nav.left - 1 && box.right <= nav.right + 1;
});
ok(tabVisible, 'the active admin tab is scrolled into view on a phone');
await clearToasts(mp);
await shot(mp, '25-money-phone');
await mp.goto(`${BASE}/admin/complaints`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=complaints-list]', { timeout: 15000 });
await mp.locator('[data-testid=complaints-list] .complaint').first().click();
await mp.waitForSelector('[data-testid=complaint-body]', { timeout: 10000 });
await shot(mp, '34-complaints-phone');
await mp.click('[data-testid=lang-toggle]');
await mp.waitForTimeout(900);
ok(await mp.locator('[data-testid=admin-tab-money]').evaluate((el) => {
  const box = el.getBoundingClientRect();
  const nav = el.parentElement.getBoundingClientRect();
  return box.left >= nav.left - 1 && box.right <= nav.right + 1;
}), 'the active tab stays in view after switching to Arabic');
await shot(mp, '28-money-phone-arabic');
await mp.click('[data-testid=lang-toggle]');
await mp.waitForTimeout(500);
await mp.goto(`${BASE}/admin/rides`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=rides-list]', { timeout: 15000 });
await mp.locator('[data-testid=rides-list] a.row').first().click();
await mp.waitForSelector('[data-testid=ride-id]', { timeout: 15000 });
if (await mp.locator('[data-testid=action-cancel]').count()) {
  await mp.click('[data-testid=action-cancel]');
  await mp.waitForSelector('[data-testid=action-sheet]', { timeout: 10000 });
  await shot(mp, '12-action-sheet-phone');
}

const rider = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const rp = await rider.newPage();
await login(rp, 'mariam@t.test', 'RydeAdmin!2026');
await rp.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await rp.waitForTimeout(1200);
ok(!/\/admin/.test(rp.url()), `a rider is kept out of /admin (landed on ${rp.url()})`);
ok(await rp.locator('[data-testid=admin-tab-rides]').count() === 0, 'a rider never sees the admin tabs');
ok(await rp.locator('.bottom-nav a[href="/admin"]').count() === 0, 'a rider gets no door to the console in the tab bar');
ok(await rp.locator('.bottom-nav').count() === 1, 'a rider still gets their own tab bar');
ok(await rp.locator('.bottom-nav').evaluate((el) => getComputedStyle(el).backdropFilter === 'none'), 'the rider tab bar stays opaque, not translucent');
await shot(rp, '13-rider-blocked');

const anon = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const ap = await anon.newPage();
await ap.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await ap.waitForSelector('#email', { timeout: 20000 });
ok(/\/login/.test(ap.url()) && /console=1/.test(ap.url()), `an unauthenticated visitor to /admin is sent to the console sign-in (landed on ${ap.url()})`);
ok(await ap.locator('#email').count() === 1, 'the console sign-in still asks for the operator email and password');
ok(await ap.locator('#forgot-password').count() === 0, 'the console sign-in offers no forgot-password link');
ok(await ap.locator('a[href="/register"]').count() === 0, 'the console sign-in offers no create-account link');
ok(!/create an account|don't have an account|forgot password/i.test(await ap.locator('body').innerText()), 'no create-account or forgot-password copy is rendered on the console sign-in');
await shot(ap, '35-console-login');
await ap.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
await ap.waitForSelector('#email', { timeout: 20000 });
ok(await ap.locator('#forgot-password').count() === 1, "the app own sign-in keeps its forgot-password link");
ok(await ap.locator('a[href="/register"]').count() === 1, "the app own sign-in keeps its create-account link");
await ap.goto(`${BASE}/login?console=1`, { waitUntil: 'domcontentloaded' });
await ap.waitForSelector('#email', { timeout: 20000 });
await ap.fill('#email', 'ops@ryde.local');
await ap.fill('#password', 'Ryde-Ops-2026!');
await ap.click('button.submit');
await ap.waitForSelector('.bottom-nav', { timeout: 20000 });
await ap.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await ap.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 20000 });
const exitStyle = await ap.locator('[data-testid=admin-exit]').evaluate((el) => {
  const cs = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  return { border: cs.borderTopWidth, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, cursor: cs.cursor, w: box.width, h: box.height, tag: el.tagName, deco: cs.textDecorationLine, arrow: el.querySelectorAll('svg').length };
});
ok(exitStyle.tag === 'A' && exitStyle.cursor === 'pointer' && exitStyle.h >= 24, `"Back to the app" is a real control (${Math.round(exitStyle.w)}x${Math.round(exitStyle.h)}, cursor ${exitStyle.cursor})`);
ok(parseFloat(exitStyle.border) > 0 && parseFloat(exitStyle.radius) > 0, `"Back to the app" carries a border and rounded shape (border ${exitStyle.border}, radius ${exitStyle.radius})`);
ok(exitStyle.arrow === 1, '"Back to the app" carries a direction arrow');
ok(await ap.locator('[data-testid=admin-exit]').isVisible(), '"Back to the app" is visible on the console shell');
await shot(ap, '36-exit-control');
await ap.click('[data-testid=admin-exit]');
await ap.waitForTimeout(1200);
ok(!/\/admin/.test(ap.url()), `"Back to the app" actually leaves the console (landed on ${ap.url()})`);
await anon.close();

await browser.close();
console.log(`\n${passed} passed, ${problems.length} failed`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
