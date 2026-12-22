#!/usr/bin/env python3
"""Owner-run, read-only Stripe/configuration preflight. Never prints secret values."""
import json, re, subprocess, sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

REGION = "us-east-2"
STACK = "knovi-billing-production-candidate"
EXPECTED = "acct_1Uo9CR3L2VZ6ULvz"
# Match the deployed server version, not merely the newer webhook version.
VERSION = "2026-11-18.endive"

def aws(*args):
    return json.loads(subprocess.check_output(["aws", *args, "--region", REGION, "--output", "json"], text=True))

def checks(config, get):
    failures=[]
    def check(label, condition):
        print(("PASS " if condition else "FAIL ") + label)
        if not condition: failures.append(label)
    check("restricted live API credential format", isinstance(config.get("stripeKey"), str) and config["stripeKey"].startswith("rk_live_"))
    check("webhook signing secret format", bool(re.fullmatch(r"whsec_[A-Za-z0-9]+", str(config.get("webhookSecret","")))))
    for key in ("plusPrice","proPrice"):
        check(key+" format", bool(re.fullmatch(r"price_[A-Za-z0-9]+", str(config.get(key,"")))))
    check("different subscription prices", config.get("plusPrice")!=config.get("proPrice"))
    check("portal configuration format", bool(re.fullmatch(r"bpc_[A-Za-z0-9]+", str(config.get("portalConfiguration","")))))
    check("taxEnabled is a JSON Boolean", type(config.get("taxEnabled")) is bool)
    if failures: return failures
    account=get("/v1/account")
    check("correct live Stripe account", account.get("id")==EXPECTED)
    check("account can accept charges", account.get("charges_enabled") is True)
    check("account can receive payouts", account.get("payouts_enabled") is True)
    if account.get("id")!=EXPECTED: return failures
    products=[]
    for name,amount in (("plusPrice",299),("proPrice",599)):
        p=get("/v1/prices/"+config[name])
        recurring=p.get("recurring") or {}
        check(name+" is active live USD monthly price at expected amount",p.get("active") is True and p.get("livemode") is True and p.get("currency")=="usd" and p.get("unit_amount")==amount and recurring.get("interval")=="month" and recurring.get("interval_count")==1)
        products.append(p.get("product"))
    check("Plus and Pro use separate products",bool(products[0]) and bool(products[1]) and products[0]!=products[1])
    portal=get("/v1/billing_portal/configurations/"+config["portalConfiguration"])
    check("customer portal configuration is active in live mode",portal.get("active") is True and portal.get("livemode") is True)
    features=portal.get("features") or {}
    check("customer cancellation is available",(features.get("subscription_cancel") or {}).get("enabled") is True)
    check("payment method updates available",(features.get("payment_method_update") or {}).get("enabled") is True)
    print("NOTE tax policy still requires owner approval; webhook signature format is not a delivery test.")
    return failures

def main():
    if input("Stripe account owner: approve a read-only configuration check (no charges)? Type VERIFY: ")!="VERIFY":
        print("Stopped."); return 1
    try:
        stack=aws("cloudformation","describe-stacks","--stack-name",STACK)["Stacks"][0]
        params={p["ParameterKey"]:p.get("ParameterValue") for p in stack["Parameters"]}
        if stack["StackStatus"]!="UPDATE_COMPLETE" or params.get("Enabled")!="false" or params.get("ExpectedAccount")!=EXPECTED:
            print("FAIL expected disabled stack/account configuration"); return 1
        meta=aws("secretsmanager","describe-secret","--secret-id","knovi/billing-production")
        if meta.get("ARN")!=params.get("SecretArn"):
            print("FAIL production secret reference does not match"); return 1
        raw=aws("secretsmanager","get-secret-value","--secret-id","knovi/billing-production")
        config=json.loads(raw["SecretString"])
        if not isinstance(config,dict): raise ValueError("not a dict")
        def get(path):
            # GET only, fixed Stripe domain; never log credentials, response bodies or URLs.
            req=Request("https://api.stripe.com"+path,headers={"Authorization":"Bearer "+config["stripeKey"],"Stripe-Version":VERSION},method="GET")
            # Do not pass Stripe credentials through redirects.
            from urllib.request import build_opener, HTTPRedirectHandler
            class NoRedirect(HTTPRedirectHandler):
                def redirect_request(self,*args,**kwargs): return None
            with build_opener(NoRedirect).open(req,timeout=15) as response:
                return json.load(response)
        bad=checks(config,get)
        print("FAIL one or more owner configuration checks" if bad else "PASS read-only configuration checks; payments still disabled.")
        return int(bool(bad))
    except HTTPError as e:
        print("FAIL Stripe API request rejected (HTTP "+str(e.code)+"). Check API version and least-privilege key access with account owner.")
    except (URLError,TimeoutError):
        print("FAIL unable to connect to Stripe")
    except Exception:
        # Never output exception string or response body; it might contain sensitive values.
        print("FAIL unable to read or validate configuration; verify AWS permissions and JSON format")
    return 1

if __name__=="__main__": sys.exit(main())
