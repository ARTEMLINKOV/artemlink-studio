import assert from "node:assert/strict";
import crypto from "node:crypto";

const base = process.env.ARTEMLINK_TEST_BASE_URL;
if (!base) throw new Error("ARTEMLINK_TEST_BASE_URL is required.");

function cookieFrom(response) {
  const values = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return values.map(value => value.split(";", 1)[0]).filter(Boolean).join("; ");
}

function combineCookies(...values) {
  return values.filter(Boolean).join("; ");
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.origin !== null) headers.set("Origin", options.origin || base);
  if (options.cookie) headers.set("Cookie", options.cookie);

  const init = { method: options.method || "GET", headers };
  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(options.body);
  }

  const response = await fetch(new URL(path, base), init);
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data, cookie: cookieFrom(response) };
}

function expectStatus(result, status, label) {
  assert.equal(result.response.status, status, `${label}: expected HTTP ${status}, got ${result.response.status}; body=${JSON.stringify(result.data)}`);
}

function wavFixture() {
  const buffer = Buffer.alloc(44);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(44100, 24);
  buffer.writeUInt32LE(176400, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(0, 40);
  return buffer;
}

function audioForm(fields, fileField, fileName, bytes) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  form.append(fileField, new Blob([bytes], { type: "audio/wav" }), fileName);
  return form;
}

const originHeaders = { "X-Test-Run": "packaged-api-verification" };
const initial = await request("/api/auth/me");
expectStatus(initial, 200, "Initial owner status");
assert.equal(initial.data.setupRequired, true, "Fresh isolated data directory must require owner setup");
assert.equal(initial.data.authenticated, false);

const forbiddenOrigin = await request("/api/auth/login", {
  method: "POST",
  origin: "https://untrusted.example",
  body: { password: "not-a-password" }
});
expectStatus(forbiddenOrigin, 403, "Cross-origin owner login");

const ownerPassword = "local-owner-smoke-test-passphrase";
const setup = await request("/api/auth/setup", { method: "POST", body: { password: ownerPassword } });
expectStatus(setup, 200, "Initial owner setup");

const setupAgain = await request("/api/auth/setup", { method: "POST", body: { password: ownerPassword } });
expectStatus(setupAgain, 409, "Duplicate owner setup");

const ownerLogin = await request("/api/auth/login", { method: "POST", body: { password: ownerPassword } });
expectStatus(ownerLogin, 200, "Owner login");
let ownerCookie = ownerLogin.cookie;
assert.match(ownerCookie, /artemlink_owner_session=/, "Owner session cookie must be set");

const ownerOrders = await request("/api/orders", { cookie: ownerCookie });
expectStatus(ownerOrders, 200, "Owner orders access");
assert.deepEqual(ownerOrders.data.orders, []);
assert.deepEqual(ownerOrders.data.archivedOrders, []);

const ownerAudit = await request("/api/admin/audit", { cookie: ownerCookie });
expectStatus(ownerAudit, 200, "Owner audit access");

const uploadDestination = await request("/api/settings/upload-destination", { cookie: ownerCookie });
expectStatus(uploadDestination, 200, "Owner storage settings access");

const socialSave = await request("/api/socials", {
  method: "PUT",
  cookie: ownerCookie,
  body: { links: [{ platform: "Telegram", url: "https://t.me/artemlink" }] }
});
expectStatus(socialSave, 200, "Save social links");
const socialPublic = await request("/api/socials");
expectStatus(socialPublic, 200, "Read public social links");
assert.equal(socialPublic.data.links.length, 1);

// Exercise the real YooMoney HTTP notification format against the packaged API.
const priorityCreate = await request("/api/stream/priority-payments", {
  method: "POST",
  body: {
    provider: "yoomoney",
    customerName: "Payment Test",
    contact: "payment@example.test",
    trackTitle: "Webhook integration test",
    artist: "ARTEMLINK"
  }
});
expectStatus(priorityCreate, 201, "Create YooMoney priority payment");
const priorityPayment = priorityCreate.data.payment;
assert.ok(priorityPayment?.id && priorityPayment?.token && priorityPayment?.label);
const notificationSecret = "local-yoomoney-smoke-test-secret";
function signYooMoney(params) {
  const canonical = Object.keys(params).sort()
    .map(key => `${key}=${encodeURIComponent(params[key]).replace(/[!'()*]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase())}`)
    .join("&");
  return crypto.createHmac("sha256", notificationSecret).update(canonical, "utf8").digest("hex");
}
const notification = {
  notification_type: "p2p-incoming",
  operation_id: "smoke-operation-20261219-001",
  amount: priorityPayment.amount,
  withdraw_amount: priorityPayment.amount,
  currency: "643",
  datetime: "2026-12-19T12:00:00Z",
  sender: "41000000000",
  codepro: "false",
  label: priorityPayment.label,
  unaccepted: "false",
  test_notification: "false"
};
const invalidNotificationForm = new FormData();
for (const [key, value] of Object.entries({ ...notification, sign: "0".repeat(64) })) invalidNotificationForm.append(key, value);
const invalidNotification = await request("/api/stream/priority-payments/yoomoney", { method: "POST", form: invalidNotificationForm });
expectStatus(invalidNotification, 403, "Reject invalid YooMoney signature");
const unsupportedNotification = { ...notification, notification_type: "p2p-outgoing" };
const unsupportedNotificationForm = new FormData();
for (const [key, value] of Object.entries({ ...unsupportedNotification, sign: signYooMoney(unsupportedNotification) })) unsupportedNotificationForm.append(key, value);
const unsupportedNotificationResult = await request("/api/stream/priority-payments/yoomoney", { method: "POST", form: unsupportedNotificationForm });
expectStatus(unsupportedNotificationResult, 200, "Acknowledge signed non-incoming YooMoney notification without crediting payment");
const stillUnpaidPriority = await request(`/api/stream/priority-payments/${priorityPayment.id}?token=${encodeURIComponent(priorityPayment.token)}`);
expectStatus(stillUnpaidPriority, 200, "Read priority payment after ignored non-incoming event");
assert.equal(stillUnpaidPriority.data.payment.status, "Ожидает оплаты");
const validNotificationForm = new FormData();
for (const [key, value] of Object.entries({ ...notification, sign: signYooMoney(notification) })) validNotificationForm.append(key, value);
const validNotification = await request("/api/stream/priority-payments/yoomoney", { method: "POST", form: validNotificationForm });
expectStatus(validNotification, 200, "Accept valid YooMoney notification");
const paidPriority = await request(`/api/stream/priority-payments/${priorityPayment.id}?token=${encodeURIComponent(priorityPayment.token)}`);
expectStatus(paidPriority, 200, "Read priority payment after webhook");
assert.equal(paidPriority.data.payment.status, "Оплачен");
const duplicateNotificationForm = new FormData();
for (const [key, value] of Object.entries({ ...notification, sign: signYooMoney(notification) })) duplicateNotificationForm.append(key, value);
const duplicateNotification = await request("/api/stream/priority-payments/yoomoney", { method: "POST", form: duplicateNotificationForm });
expectStatus(duplicateNotification, 200, "Acknowledge duplicate YooMoney notification without double-processing");

const wav = wavFixture();
const customerRegister = await request("/api/customer/register", {
  method: "POST",
  body: { name: "Test Customer", email: "customer@example.test", password: "local-customer-smoke-test-passphrase" }
});
expectStatus(customerRegister, 200, "Customer registration");
let customerCookie = customerRegister.cookie;
assert.match(customerCookie, /artemlink_customer_session=/, "Customer session cookie must be set");

const customerMe = await request("/api/customer/me", { cookie: customerCookie });
expectStatus(customerMe, 200, "Customer session status");
assert.equal(customerMe.data.customer.email, "customer@example.test");
const customerDirectory = await request("/api/admin/customers", { cookie: ownerCookie });
expectStatus(customerDirectory, 200, "Owner reads customer account directory");
assert.equal(customerDirectory.data.customers[0]?.email, "customer@example.test");

const presence = await request("/api/customer/presence", { method: "POST", cookie: customerCookie, body: { page: "client" } });
expectStatus(presence, 200, "Customer online heartbeat");
const onlineWithoutOwner = await request("/api/admin/online");
expectStatus(onlineWithoutOwner, 401, "Online customer list requires owner");
const onlineWithOwner = await request("/api/admin/online", { cookie: ownerCookie });
expectStatus(onlineWithOwner, 200, "Owner reads online customers");
assert.equal(onlineWithOwner.data.customers[0]?.email, "customer@example.test");

const createOrder = await request("/api/orders", {
  method: "POST",
  cookie: customerCookie,
  body: {
    name: "Test Customer",
    email: "customer@example.test",
    country: "Беларусь",
    service: "Сведение + мастеринг",
    track: "Integration test track",
    brief: "Automated isolated test order"
  }
});
expectStatus(createOrder, 201, "Customer order creation");
const orderId = createOrder.data.order?.id;
const uploadToken = createOrder.data.order?.uploadToken;
assert.match(orderId || "", /^[0-9a-f-]{36}$/i, "Order ID must be a UUID");
assert.ok(uploadToken, "Order upload token must be returned");

const prepaymentChatSend = await request(`/api/orders/${orderId}/chat`, { method: "POST", cookie: customerCookie, body: { body: "Chat must work before payment." } });
expectStatus(prepaymentChatSend, 403, "Customer chat is locked before payment");
const prepaymentChatRead = await request(`/api/orders/${orderId}/chat`, { cookie: customerCookie });
expectStatus(prepaymentChatRead, 403, "Customer cannot read project chat before payment");
const markPaid = await request(`/api/orders/${orderId}/payment`, { method: "PATCH", cookie: ownerCookie, body: { paymentStatus: "Оплачен" } });
expectStatus(markPaid, 200, "Owner confirms order payment");
const paidChatSend = await request(`/api/orders/${orderId}/chat`, { method: "POST", cookie: customerCookie, body: { body: "Payment confirmed. Starting the project." } });
expectStatus(paidChatSend, 200, "Customer starts project chat after payment");
const paidChatRead = await request(`/api/orders/${orderId}/chat`, { cookie: customerCookie });
expectStatus(paidChatRead, 200, "Customer reads project chat after payment");
assert.equal(paidChatRead.data.messages.length, 1);

const uploadForm = audioForm({ uploadToken }, "files", "source.wav", wav);
const upload = await request(`/api/orders/${orderId}/files`, { method: "POST", cookie: customerCookie, form: uploadForm });
expectStatus(upload, 201, "Customer source upload");
const uploadedFileId = upload.data.files?.[0]?.id;
assert.match(uploadedFileId || "", /^[0-9a-f-]{36}$/i, "Uploaded file ID must be a UUID");

const repeatedUpload = await request(`/api/orders/${orderId}/files`, {
  method: "POST",
  cookie: customerCookie,
  form: audioForm({ uploadToken }, "files", "duplicate.wav", wav)
});
expectStatus(repeatedUpload, 403, "Single-use upload token");

const privateDownload = await request(`/api/files/${uploadedFileId}`, { cookie: customerCookie });
expectStatus(privateDownload, 200, "Customer downloads own source file");
assert.equal(privateDownload.response.headers.get("content-type"), "audio/wav");

const secondCustomer = await request("/api/customer/register", {
  method: "POST",
  body: { name: "Other Customer", email: "other@example.test", password: "local-second-customer-smoke-test-passphrase" }
});
expectStatus(secondCustomer, 200, "Second customer registration");
const deniedDownload = await request(`/api/files/${uploadedFileId}`, { cookie: secondCustomer.cookie });
expectStatus(deniedDownload, 403, "Customer cannot download another customer's file");
const customerIdA=(await request("/api/customer/me",{cookie:customerCookie})).data.customer.id;
const customerIdB=(await request("/api/customer/me",{cookie:secondCustomer.cookie})).data.customer.id;
const friendAsk=await request("/api/customer/social",{method:"POST",cookie:customerCookie,body:{action:"friend_request",targetId:customerIdB}});
expectStatus(friendAsk,200,"Friend request");
const friendAccept=await request("/api/customer/social",{method:"POST",cookie:secondCustomer.cookie,body:{action:"accept_request",targetId:customerIdA}});
expectStatus(friendAccept,200,"Accept friend request");
assert.equal(friendAccept.data.friends.some(person=>person.id===customerIdA),true,"Accepted friend appears in friend list");
const dm=await request("/api/customer/messages",{method:"POST",cookie:customerCookie,body:{recipientId:customerIdB,body:"Read receipt test"}});
expectStatus(dm,200,"Direct message");
const directConversations=await request("/api/customer/messages",{cookie:customerCookie});
expectStatus(directConversations,200,"Direct conversation list");
assert.equal(directConversations.data.conversations.some(person=>person.id===customerIdB),true);

const readDm=await request(`/api/customer/messages?with=${encodeURIComponent(customerIdA)}`,{cookie:secondCustomer.cookie});
expectStatus(readDm,200,"Read direct message");
assert.ok(readDm.data.messages.at(-1).readAt,"Message read timestamp");
const senderReceipt=await request(`/api/customer/messages?with=${encodeURIComponent(customerIdB)}`,{cookie:customerCookie});
expectStatus(senderReceipt,200,"Sender sees read receipt");
assert.ok(senderReceipt.data.messages.at(-1).readAt,"Sender sees read timestamp");
const block=await request("/api/customer/social",{method:"POST",cookie:customerCookie,body:{action:"block",targetId:customerIdB}});
expectStatus(block,200,"Block customer");
const blockedDm=await request("/api/customer/messages",{method:"POST",cookie:secondCustomer.cookie,body:{recipientId:customerIdA,body:"Blocked message"}});
expectStatus(blockedDm,400,"Blocked direct message rejected");
const presenceB=await request("/api/customer/presence",{method:"POST",cookie:secondCustomer.cookie,body:{page:"client"}});
expectStatus(presenceB,200,"Second customer presence heartbeat");
const visiblePresence=await request(`/api/customer/public/${encodeURIComponent(customerIdB)}`,{cookie:customerCookie});
expectStatus(visiblePresence,200,"Visible public presence");
assert.equal(visiblePresence.data.profile.online,true);
const privatePresence=await request("/api/customer/social",{method:"POST",cookie:secondCustomer.cookie,body:{action:"set_privacy",showPresence:false}});
expectStatus(privatePresence,200,"Hide presence");
const hiddenPresence=await request(`/api/customer/public/${encodeURIComponent(customerIdB)}`,{cookie:customerCookie});
expectStatus(hiddenPresence,200,"Hidden public presence");
assert.equal(hiddenPresence.data.profile.online,false);
assert.equal(hiddenPresence.data.profile.lastSeen,null);
const unblock=await request("/api/customer/social",{method:"POST",cookie:customerCookie,body:{action:"unblock",targetId:customerIdB}});
expectStatus(unblock,200,"Unblock customer");



const ownerOrderList = await request("/api/orders", { cookie: ownerCookie });
expectStatus(ownerOrderList, 200, "Owner sees created order");
assert.equal(ownerOrderList.data.orders.length, 1);
const archiveOrder = await request(`/api/orders/${orderId}`, { method: "PATCH", cookie: ownerCookie, body: { archived: true } });
expectStatus(archiveOrder, 200, "Owner archives an order");
const archivedOrderList = await request("/api/orders", { cookie: ownerCookie });
expectStatus(archivedOrderList, 200, "Owner lists archived orders");
assert.equal(archivedOrderList.data.orders.length, 0);
assert.equal(archivedOrderList.data.archivedOrders.length, 1);
const restoreOrder = await request(`/api/orders/${orderId}`, { method: "PATCH", cookie: ownerCookie, body: { archived: false } });
expectStatus(restoreOrder, 200, "Owner restores an archived order");

const payment = await request(`/api/orders/${orderId}/payment`, {
  method: "PATCH",
  cookie: ownerCookie,
  body: { paymentStatus: "Оплачен", price: "100 BYN", dueDate: "2026-12-31" }
});
expectStatus(payment, 200, "Owner updates payment status");

const contractSave = await request(`/api/orders/${orderId}/contract`, {
  method: "PUT",
  cookie: ownerCookie,
  body: { price: "100", currency: "BYN", dueDate: "2026-12-31", scope: "Mix and master", revisions: "2" }
});
expectStatus(contractSave, 200, "Owner saves order contract");
const contractHash = contractSave.data.contract?.versionHash;
assert.ok(contractHash, "Contract version hash must be returned");

const customerContract = await request(`/api/orders/${orderId}/contract`, { cookie: customerCookie });
expectStatus(customerContract, 200, "Customer reads own contract");
const contractAccept = await request(`/api/orders/${orderId}/contract`, {
  method: "POST",
  cookie: customerCookie,
  body: { versionHash: contractHash, signatureData: `data:image/png;base64,${(() => { const png = Buffer.alloc(128); Buffer.from([137,80,78,71,13,10,26,10]).copy(png); return png.toString("base64"); })()}` }
});
expectStatus(contractAccept, 200, "Customer accepts contract");

const chatSend = await request(`/api/orders/${orderId}/chat`, {
  method: "POST",
  cookie: customerCookie,
  body: { body: "Hello from automated test." }
});
expectStatus(chatSend, 200, "Customer sends project chat message");
const chatRead = await request(`/api/orders/${orderId}/chat`, { cookie: customerCookie });
expectStatus(chatRead, 200, "Customer reads project chat");
assert.equal(chatRead.data.messages.length, 2);

const versionUpload = await request(`/api/orders/${orderId}/versions`, {
  method: "POST",
  cookie: ownerCookie,
  form: audioForm({ label: "Mix v1" }, "file", "mix-v1.wav", wav)
});
expectStatus(versionUpload, 201, "Owner uploads finished version");
const versions = await request(`/api/orders/${orderId}/versions`, { cookie: ownerCookie });
expectStatus(versions, 200, "Owner lists finished versions");
assert.equal(versions.data.versions.length, 1);
const versionId = versions.data.versions[0].id;
const customerVersion = await request(`/api/files/${versionId}`, { cookie: customerCookie });
expectStatus(customerVersion, 200, "Paid customer downloads finished version");

const portfolioUpload = await request("/api/admin/portfolio", {
  method: "POST",
  cookie: ownerCookie,
  form: audioForm({ title: "Test sample", artist: "ARTEMLINK", genre: "Electronic", description: "Test" }, "mixed", "sample.wav", wav)
});
expectStatus(portfolioUpload, 201, "Owner adds portfolio sample");
const portfolio = await request("/api/portfolio");
expectStatus(portfolio, 200, "Public portfolio listing");
assert.equal(portfolio.data.samples.length, 1);
const portfolioId = portfolio.data.samples[0].id;
const publicAudio = await request(`/api/portfolio/${portfolioId}/file?kind=mixed`);
expectStatus(publicAudio, 200, "Public portfolio audio playback");

const supportCreate = await request("/api/support", {
  method: "POST",
  body: { name: "Test Guest", email: "guest@example.test", body: "Automated support test message." }
});
expectStatus(supportCreate, 201, "Guest creates support thread");
const supportId = supportCreate.data.threadId;
assert.match(supportId || "", /^[0-9a-f-]{36}$/i);
const supportCookie = supportCreate.cookie;
assert.match(supportCookie, new RegExp(`artemlink_support_${supportId}=`), "Support access cookie must be set");

const supportRead = await request(`/api/support/${supportId}`, { cookie: supportCookie });
expectStatus(supportRead, 200, "Guest reads own support thread");
const supportReply = await request(`/api/support/${supportId}`, {
  method: "POST",
  cookie: supportCookie,
  body: { body: "Follow-up from automated test." }
});
expectStatus(supportReply, 200, "Guest replies to support thread");
const forgotPassword = await request("/api/customer/password/forgot", { method: "POST", body: { email: "customer@example.test" } });
expectStatus(forgotPassword, 200, "Customer forgot-password request");
const resetQueue = await request("/api/admin/password-resets", { cookie: ownerCookie });
expectStatus(resetQueue, 200, "Owner lists password reset requests");
assert.equal(resetQueue.data.requests.length, 1);
const issuedReset = await request("/api/admin/password-resets", { method: "POST", cookie: ownerCookie, body: { requestId: resetQueue.data.requests[0].id } });
expectStatus(issuedReset, 200, "Owner issues one-time reset link");
assert.ok(issuedReset.data.token);
const resetPassword = await request("/api/customer/password/reset", { method: "POST", body: { token: issuedReset.data.token, password: "Customer-Password-Recovered-2026" } });
expectStatus(resetPassword, 200, "Customer completes password reset");
const revokedCustomerSession = await request("/api/customer/orders", { cookie: customerCookie });
expectStatus(revokedCustomerSession, 401, "Password reset revokes old customer sessions");
const customerRelogin = await request("/api/customer/login", { method: "POST", body: { email: "customer@example.test", password: "Customer-Password-Recovered-2026" } });
expectStatus(customerRelogin, 200, "Customer logs in with recovered password");
customerCookie = customerRelogin.cookie;

const ownerSupport = await request("/api/support", { cookie: ownerCookie });
expectStatus(ownerSupport, 200, "Owner lists support threads");
assert.equal(ownerSupport.data.threads.length, 1);

const passwordChange = await request("/api/auth/password", {
  method: "POST",
  cookie: ownerCookie,
  body: {
    currentPassword: ownerPassword,
    newPassword: "Artemlink-Test-Owner-Password-Rotated-2026",
    confirmPassword: "Artemlink-Test-Owner-Password-Rotated-2026"
  }
});
expectStatus(passwordChange, 200, "Owner password rotation");
const rotatedCookie = passwordChange.cookie;
assert.match(rotatedCookie, /artemlink_owner_session=/);

const oldSession = await request("/api/orders", { cookie: ownerCookie });
expectStatus(oldSession, 401, "Password rotation revokes old owner session");
const newSession = await request("/api/orders", { cookie: rotatedCookie });
expectStatus(newSession, 200, "Rotated owner session remains active");

const ownerLogout = await request("/api/auth/logout", { method: "POST", cookie: rotatedCookie });
expectStatus(ownerLogout, 200, "Owner logout");
const loggedOutOwner = await request("/api/orders", { cookie: rotatedCookie });
expectStatus(loggedOutOwner, 401, "Owner logout revokes session");

const customerLogout = await request("/api/customer/logout", { method: "POST", cookie: customerCookie });
expectStatus(customerLogout, 200, "Customer logout");
const loggedOutCustomer = await request("/api/customer/orders", { cookie: customerCookie });
expectStatus(loggedOutCustomer, 401, "Customer logout revokes session");

console.log("Packaged API integration tests passed: owner setup/login/password rotation/logout, customer registration/session/order, online presence, reversible order archive, secure password recovery, upload-token replay protection, private file authorization, payment, signed contract acceptance, pre-payment project chat, finished-version delivery, portfolio upload/playback, social links, and support messaging.");
