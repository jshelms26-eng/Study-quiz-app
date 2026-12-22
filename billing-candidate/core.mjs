// Public billing requires explicit owner rollout; empty lists always fail closed.
export function createPilotGate({mode,origin,subjects,rollout="pilot"}) {
  const list=typeof subjects==="string"?subjects.split(",").map(s=>s.trim()).filter(Boolean):[];
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const allow=new Set(list);
  const publicMode=rollout==="public"&&mode==="live";
  const ready=list.length>0&&list.every(s=>uuid.test(s))&&
    (rollout==="pilot"||publicMode)&&
    (mode==="live"?origin==="https://studyknovi.app":mode==="sandbox"&&typeof origin==="string"&&origin.startsWith("https://")&&origin!=="https://studyknovi.app");
  return Object.freeze({ready,publicMode:ready&&publicMode,allowSubject:s=>ready&&typeof s==="string"&&uuid.test(s)&&(publicMode||allow.has(s))});
}
function modeObject(value, live) {
  if (!value || value.livemode !== live) throw new Error("Unexpected billing environment");
  return value;
}
function hosted(url, hostname) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== hostname || u.username || u.password) throw new Error("Unexpected Stripe redirect");
  return u.href;
}
export function membership(subscriptions, customer, blocked, plans, live) {
  const free = {tier:"free",allowance:50};
  if (blocked) return free;
  const eligible = subscriptions.filter(s => {
    modeObject(s,live);
    const invoice = s.latest_invoice;
    return s.customer === customer && s.status === "active" && invoice?.status === "paid" &&
      invoice.livemode === live && s.items?.data?.length === 1 &&
      s.items.data[0].quantity === 1 && !s.items.has_more;
  });
  if (eligible.length !== 1) return free;
  const tier = ["plus","pro"].find(k => {
    const p=eligible[0].items.data[0].price;
    return p?.id === plans[k].price && p?.currency === "usd" &&
      p?.unit_amount === plans[k].amount && p?.recurring?.interval === "month" &&
      p?.recurring?.interval_count === 1 && p?.livemode === live;
  });
  return tier ? {tier,allowance:plans[tier].allowance} : free;
}
// Repository atomically persists the customer mapping, event receipt and membership grant.
export function createBilling({stripe, repository, allowSubject, expectedAccount, origin, config}) {
  if(typeof allowSubject!=="function"||!/^acct_[A-Za-z0-9]+$/.test(expectedAccount||""))throw Error("Missing account authorization");
  const {live,plans,portalConfiguration,taxEnabled}=config??{};
  if(typeof live!=="boolean"||typeof taxEnabled!=="boolean"||!/^bpc_[A-Za-z0-9]+$/.test(portalConfiguration||""))throw Error("Incomplete billing settings");
  for(const [tier,amount,allowance] of [["plus",299,500],["pro",599,2000]]){
    const p=plans?.[tier];
    if(!/^price_[A-Za-z0-9]+$/.test(p?.price||"")||p.amount!==amount||p.allowance!==allowance)throw Error("Invalid plan configuration");
  }
  if(plans.plus.price===plans.pro.price)throw Error("Duplicate plan prices");
  const valid = new URL(origin);
  if (valid.protocol !== "https:" || valid.pathname !== "/" || valid.search || valid.hash) throw new Error("Invalid return origin");
  const returnUrl=valid.origin + "/";
  const testObject=value=>modeObject(value,live);
  const operationPrefix=live?"knovi-billing-":"knovi-test-billing-";
  const modeStatus=()=>({sandbox:!live});
  async function authorize(subject) {
    if (!allowSubject(subject)) throw new Error("Billing access unavailable");
    const acct=await stripe.accounts.retrieve();
    if (acct.id !== expectedAccount) throw new Error("Wrong Stripe account");
  }
  async function current(row) {
    if (!row?.customer) return {tier:"free",allowance:50};
    const result=await stripe.subscriptions.list({customer:row.customer,status:"all",limit:100,expand:["data.latest_invoice"]});
    if (result.has_more) throw new Error("Subscription list exceeds limit");
    return membership(result.data,row.customer,row.blocked,plans,live);
  }
  return {
    async status(subject) {
      await authorize(subject);
      const row = await repository.read(subject);
      return {...modeStatus(), ...await current(row), customer:!!row?.customer};
    },
    async checkout(subject,tier) {
      await authorize(subject);
      if (!["plus","pro"].includes(tier)) throw new Error("Unknown plan");
      // withUserLock must persist the pending checkout operation BEFORE any Stripe write.
      return repository.withUserLock(subject,async tx => {
        let row=await tx.read();
        if(row?.blocked)throw Error("Billing under review");
        if (!row?.customer) {
          const customer=testObject(await stripe.customers.create({}, {idempotencyKey:operationPrefix+"customer-"+subject}));
          await tx.bindCustomer(customer.id);
          row=await tx.read();
        }
        const subscriptions=await stripe.subscriptions.list({customer:row.customer,status:"all",limit:100});
        if (subscriptions.has_more || subscriptions.data.some(s=>testObject(s).status!=="canceled" && s.status!=="incomplete_expired")) throw new Error("Manage the existing subscription in the billing portal");
        let op=await tx.reserveCheckout(tier);
        if(!op.sessionId && Number.isFinite(op.createdAt) && Date.now()-op.createdAt>22*3600000)throw Error("Uncertain checkout requires reconciliation");
        if (op.sessionId) {
          let previous=testObject(await stripe.checkout.sessions.retrieve(op.sessionId));
          if(previous.id!==op.sessionId||previous.customer!==row.customer||previous.mode!=="subscription")throw Error("Checkout identity mismatch");
          if(previous.status==="open"&&op.tier===tier)return {...modeStatus(),url:hosted(previous.url,"checkout.stripe.com")};
          // A requested plan switch may close only an unpaid, unstarted checkout.
          const unpaid=s=>s.id===op.sessionId&&s.customer===row.customer&&s.mode==="subscription"&&s.payment_status==="unpaid"&&!s.subscription&&!s.payment_intent;
          if(!unpaid(previous))throw Error("Existing checkout requires reconciliation");
          if(previous.status==="open")previous=testObject(await stripe.checkout.sessions.expire(op.sessionId));
          if(previous.status!=="expired"||!unpaid(previous))throw Error("Could not verify checkout expiration");
          await tx.clearCheckout(op.id);
          op=await tx.reserveCheckout(tier);
          if(op.sessionId||op.tier!==tier)throw Error("Checkout reservation changed");
        }
        if (op.tier!==tier) throw new Error("A different checkout is pending recovery");
        const session=testObject(await stripe.checkout.sessions.create({
          customer:row.customer,mode:"subscription",line_items:[{price:plans[tier].price,quantity:1}],
          success_url:returnUrl+(live?"?checkout=complete":"?sandbox_checkout=complete"),cancel_url:returnUrl+(live?"?checkout=cancelled":"?sandbox_checkout=cancelled"),
          managed_payments:{enabled:false},automatic_tax:{enabled:taxEnabled},integration_identifier:"knovi_billing_qhzpmwue"
        },{idempotencyKey:operationPrefix+"checkout-"+op.id}));
        await tx.attachSession(op.id,session.id);
        return {...modeStatus(),url:hosted(session.url,"checkout.stripe.com")};
      });
    },
    async portal(subject) {
      await authorize(subject);
      const row=await repository.read(subject);
      if (!row?.customer) throw new Error("No billing customer");
      const session=testObject(await stripe.billingPortal.sessions.create({
        customer:row.customer,configuration:portalConfiguration,return_url:returnUrl
      }));
      return {...modeStatus(),url:hosted(session.url,"billing.stripe.com")};
    },
    async webhook(raw,signature,secret) {
      const event=testObject(stripe.webhooks.constructEvent(raw,signature,secret));
      const acct=await stripe.accounts.retrieve();
      if(acct.id!==expectedAccount)throw Error("Wrong Stripe account");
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
      if (!subject || !allowSubject(subject)) return {ignored:true};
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
