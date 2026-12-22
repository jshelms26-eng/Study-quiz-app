#!/usr/bin/env python3
"""Owner-only recovery of one abandoned, verified unpaid pilot checkout."""
import json, re, subprocess, time
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError

REGION="us-east-2"
STACK="knovi-billing-production-candidate"
TABLE="knovi-billing-production"
SECRET="knovi/billing-production"
VERSION="2026-11-18.endive"

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def aws(*args):
    raw=subprocess.check_output(["aws",*args,"--region",REGION,"--output","json","--no-cli-pager"],text=True,stderr=subprocess.DEVNULL)
    return json.loads(raw) if raw.strip() else {}

def validate_session(s, session_id, customer):
    return (s.get("id")==session_id and s.get("customer")==customer and
            s.get("livemode") is True and s.get("mode")=="subscription" and
            s.get("payment_status")=="unpaid" and not s.get("subscription") and
            not s.get("payment_intent") and s.get("status") in {"open","expired"})

def main():
    stack=aws("cloudformation","describe-stacks","--stack-name",STACK)["Stacks"][0]
    p={x["ParameterKey"]:x["ParameterValue"] for x in stack["Parameters"]}
    subject=p.get("TestSubjects","")
    if not(stack["StackStatus"]=="UPDATE_COMPLETE" and p.get("BillingMode")=="live" and p.get("Enabled")=="true" and re.fullmatch(r"[\da-fA-F]{8}(?:-[\da-fA-F]{4}){3}-[\da-fA-F]{12}",subject)):
        raise ValueError("Not a single-account live pilot")
    key=json.dumps({"pk":{"S":"USER#"+subject}})
    def row():
        return aws("dynamodb","get-item","--table-name",TABLE,"--key",key,"--consistent-read").get("Item",{})
    item=row()
    op=item.get("checkout",{}).get("M",{})
    if not op:
        print("PASS: no pending checkout; refresh membership and try Pro.");return 0
    session_id=op.get("sessionId",{}).get("S","")
    operation=op.get("id",{}).get("S","")
    tier=op.get("tier",{}).get("S")
    customer=item.get("customer",{}).get("S","")
    if tier!="plus" or not re.fullmatch(r"cs_live_[A-Za-z0-9_]+",session_id) or not re.fullmatch(r"[\da-fA-F-]{36}",operation) or not re.fullmatch(r"cus_[A-Za-z0-9_]+",customer):
        raise ValueError("Unexpected checkout; manual owner review required")
    if aws("secretsmanager","describe-secret","--secret-id",SECRET).get("ARN")!=p.get("SecretArn"):
        raise ValueError("Secret reference mismatch")
    config=json.loads(aws("secretsmanager","get-secret-value","--secret-id",SECRET)["SecretString"])
    if not config.get("stripeKey","").startswith("rk_live_"):
        raise ValueError("Expected restricted live credential")
    def stripe(path,method="GET"):
        req=Request("https://api.stripe.com"+path,headers={"Authorization":"Bearer "+config["stripeKey"],"Stripe-Version":VERSION},method=method,data=b"" if method=="POST" else None)
        with build_opener(NoRedirect).open(req,timeout=15) as res: return json.load(res)
    if stripe("/v1/account").get("id")!=p.get("ExpectedAccount"):
        raise ValueError("Wrong Stripe account")
    path="/v1/checkout/sessions/"+session_id
    session=stripe(path)
    if not validate_session(session,session_id,customer):
        raise ValueError("Checkout is not verified unpaid")
    items=stripe(path+"/line_items?limit=2")
    if items.get("has_more") or len(items.get("data",[]))!=1 or items["data"][0].get("price",{}).get("id")!=config.get("plusPrice"):
        raise ValueError("Plan mismatch")
    print("Verified: selected pilot account's unpaid Plus checkout. No subscription or payment is being cancelled.")
    if input("Stripe account owner: type EXPIRE to release only this unpaid checkout: ")!="EXPIRE":
        print("Stopped.");return 1
    if session["status"]=="open":
        session=stripe(path+"/expire","POST")
    if not(validate_session(session,session_id,customer) and session["status"]=="expired"):
        raise ValueError("Could not verify expiration")
    # Normally the signed expiration webhook clears the reservation. Otherwise release
    # precisely this expired, unpaid operation using a conditional update; never change credits.
    item=row()
    if not item.get("checkout"):
        print("PASS: expired unpaid checkout released; refresh membership and select Pro.");return 0
    values=json.dumps({":id":{"S":operation},":session":{"S":session_id},":plus":{"S":"plus"},":customer":{"S":customer},":now":{"N":str(int(time.time()*1000))}})
    try:
        aws("dynamodb","update-item","--table-name",TABLE,"--key",key,"--update-expression","REMOVE checkout",
            "--condition-expression","checkout.id = :id AND checkout.sessionId = :session AND checkout.tier = :plus AND customer = :customer AND (attribute_not_exists(leaseToken) OR leaseExpires < :now)",
            "--expression-attribute-values",values)
    except subprocess.CalledProcessError:
        if row().get("checkout"):
            print("Checkout expired, but a concurrent update is still running. Refresh membership shortly; do not clear an unverified reservation.");return 1
    print("PASS: expired unpaid checkout released; refresh membership and select Pro.")
    return 0

if __name__=="__main__":
    try: raise SystemExit(main())
    except (HTTPError,ValueError,subprocess.CalledProcessError,KeyError,TypeError,TimeoutError,OSError):
        print("Stopped safely. Could not verify or release the unpaid checkout; no credentials printed.")
        raise SystemExit(1)
