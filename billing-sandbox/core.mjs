// Sandbox only. Never write to the production credit table.
export const plans = Object.freeze({
  plus: Object.freeze({price:"price_1UpCo5QOxR2oPqZrlN1eX83G", allowance:500, amount:299}),
  pro: Object.freeze({price:"price_1UpCoDQOxR2oPqZrXEmVBGq7", allowance:2000, amount:599})
});
export const portalConfiguration = "bpc_1UpCp4QOxR2oPqZr7TqBifYK";
const origin = "https://studyknovi.app";
function testObject(value) {
  if (!value || value.livemode !== false) throw new Error("Not a sandbox object");
  return value;
}
function hosted(url, hostname) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== hostname || u.username || u.password) throw new Error("Unexpected Stripe redirect");
  return u.href;
}
export function membership(subscriptions, customer, blocked = false) {
  const free = {tier:"free",allowance:50};
  if (blocked) return free;
  const eligible = subscriptions.filter(s => {
    testObject(s);
    const invoice = s.latest_invoice;
    return s.customer === customer && s.status === "active" && invoice?.status === "paid" &&
      invoice.livemode === false && s.items?.data?.length === 1 &&
      s.items.data[0].quantity === 1 && !s.items.has_more;
  });
  if (eligible.length !== 1) return free;
  const tier = Object.keys(plans).find(k => {
    const p=eligible[0].items.data[0].price;
    return p?.id === plans[k].price && p?.currency === "usd" &&
      p?.unit_amount === plans[k].amount && p?.recurring?.interval === "month" &&
      p?.recurring?.interval_count === 1 && p?.livemode === false;
  });
  return tier ? {tier,allowance:plans[tier].allowance} : free;
}
// The repository MUST atomically reserve per-user operations, persist customer ownership,
// and never use the production account or credit table. See README for required invariants.
export function createBilling({stripe, repository, allowedSubjects, sandboxAccount, sandboxOrigin = origin}) {
  if (!(allowedSubjects instanceof Set) || !allowedSubjects.size) throw new Error("Sandbox allowlist required");
  if (!/^acct_[A-Za-z0-9]+$/.test(sandboxAccount || "")) throw new Error("Sandbox account required");
  const valid = new URL(sandboxOrigin);
  if (valid.protocol !== "https:" || valid.pathname !== "/" || valid.search || valid.hash) throw new Error("Invalid return origin");
  const returnUrl=valid.origin + "/";
  async function authorize(subject) {
    if (!allowedSubjects.has(subject)) throw new Error("Sandbox access unavailable");
    const acct=await stripe.accounts.retrieve();
    if (acct.id !== sandboxAccount) throw new Error("Wrong Stripe account");
  }
  async function current(row) {
    if (!row?.customer) return {tier:"free",allowance:50};
    const result=await stripe.subscriptions.list({customer:row.customer,status:"all",limit:100,expand:["data.latest_invoice"]});
    if (result.has_more) throw new Error("Subscription list exceeds limit");
    return membership(result.data,row.customer,row.blocked);
  }
  return {
    async status(subject) {
      await authorize(subject);
      const row = await repository.read(subject);
      return {sandbox:true, ...await current(row), customer:!!row?.customer};
    },
    async checkout(subject,tier) {
      await authorize(subject);
      if (!Object.hasOwn(plans,tier)) throw new Error("Unknown plan");
      // withUserLock must persist the pending checkout operation BEFORE any Stripe write.
      return repository.withUserLock(subject,async tx => {
        let row=await tx.read();
        if(row?.blocked)throw Error("Test billing under review");
        if (!row?.customer) {
          const customer=testObject(await stripe.customers.create({}, {idempotencyKey:"knovi-sandbox-customer-"+subject}));
          await tx.bindCustomer(customer.id);
          row=await tx.read();
        }
        const subscriptions=await stripe.subscriptions.list({customer:row.customer,status:"all",limit:100});
        if (subscriptions.has_more || subscriptions.data.some(s=>testObject(s).status!=="canceled" && s.status!=="incomplete_expired")) throw new Error("Manage the existing subscription in the billing portal");
        const op=await tx.reserveCheckout(tier);
        if(!op.sessionId && Number.isFinite(op.createdAt) && Date.now()-op.createdAt>22*3600000)throw Error("Uncertain checkout requires reconciliation");
        if (op.tier!==tier) throw new Error("A different checkout is already open");
        if (op.sessionId) {
          const previous=testObject(await stripe.checkout.sessions.retrieve(op.sessionId));
          if (previous.status==="open") return {sandbox:true,url:hosted(previous.url,"checkout.stripe.com")};
          await tx.clearCheckout(op.id);
          throw new Error("Checkout already closed; refresh sandbox status");
        }
        const session=testObject(await stripe.checkout.sessions.create({
          customer:row.customer,mode:"subscription",line_items:[{price:plans[tier].price,quantity:1}],
          success_url:returnUrl+"?sandbox_checkout=complete",cancel_url:returnUrl+"?sandbox_checkout=cancelled",
          managed_payments:{enabled:false},integration_identifier:"knovi_sandbox_qhzpmwue"
        },{idempotencyKey:"knovi-sandbox-checkout-"+op.id}));
        await tx.attachSession(op.id,session.id);
        return {sandbox:true,url:hosted(session.url,"checkout.stripe.com")};
      });
    },
    async portal(subject) {
      await authorize(subject);
      const row=await repository.read(subject);
      if (!row?.customer) throw new Error("No sandbox billing customer");
      const session=testObject(await stripe.billingPortal.sessions.create({
        customer:row.customer,configuration:portalConfiguration,return_url:returnUrl
      }));
      return {sandbox:true,url:hosted(session.url,"billing.stripe.com")};
    },
    async webhook(raw,signature,secret) {
      const event=testObject(stripe.webhooks.constructEvent(raw,signature,secret));
      const acct=await stripe.accounts.retrieve();
      if(acct.id!==sandboxAccount)throw Error("Wrong Stripe account");
      const types=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired","customer.subscription.created","customer.subscription.updated","customer.subscription.deleted","invoice.paid","invoice.payment_failed"]);
      const riskTypes=new Set(["charge.dispute.created","charge.refunded","radar.early_fraud_warning.created"]);
      const risk=riskTypes.has(event.type);
      if (!types.has(event.type) && !risk) return {ignored:true};
      let customer=event.data.object.customer;
      if(risk){
        const chargeId=event.type==="charge.refunded"?event.data.object.id:event.data.object.charge;
        if(typeof chargeId!=="string")throw Error("Missing risk charge");
        const charge=testObject(await stripe.charges.retrieve(chargeId));
        customer=charge.customer;
      }
      if (typeof customer!=="string") throw new Error("Missing event customer");
      const subject=await repository.subjectForCustomer(customer);
      if (!subject || !allowedSubjects.has(subject)) return {ignored:true};
      return repository.withUserLock(subject,async tx=>{
        const row=await tx.read();
        if (row?.customer!==customer) throw new Error("Customer mismatch");
        // Refresh authoritative current state rather than treating an old event as latest.
        const state=risk?{tier:"free",allowance:50}:await current(row);
        await tx.recordEvent(event.id,state,event.type,event.data.object.id,risk);
        return {received:true};
      });
    }
  };
}
