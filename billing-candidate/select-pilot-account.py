#!/usr/bin/env python3
"""Select an owner-controlled test account while the live candidate remains disabled."""
import getpass, json, re, subprocess, sys, tempfile, time
from pathlib import Path
REGION="us-east-2"
STACK="knovi-billing-production-candidate"
POOL="us-east-2_cdV52773x"
UUID=re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",re.I)

def aws(*args):
    raw=subprocess.check_output(["aws",*args,"--region",REGION,"--output","json","--no-cli-pager"],text=True,stderr=subprocess.DEVNULL)
    return json.loads(raw) if raw.strip() else {}

def stack():
    s=aws("cloudformation","describe-stacks","--stack-name",STACK)["Stacks"][0]
    p={x["ParameterKey"]:x["ParameterValue"] for x in s["Parameters"]}
    if s["StackStatus"]!="UPDATE_COMPLETE" or p.get("Enabled")!="false" or p.get("BillingMode")!="live" or not p.get("ArtifactKey","").startswith("disabled-pilot/"):
        raise ValueError("Expected disabled reviewed pilot")
    return p

def main():
    p=stack()
    print("This step ONLY selects the account; no payment or live access will be enabled.")
    email=getpass.getpass("Adult account owner's verified Knovi email (hidden): ").strip()
    if not re.fullmatch(r"[^\s@\"\\]+@[^\s@\"\\]+",email):
        print("Invalid email format.");return 1
    result=aws("cognito-idp","list-users","--user-pool-id",POOL,"--filter",'email = "'+email+'"')
    matched=[]
    for u in result.get("Users",[]):
        a={x["Name"]:x["Value"] for x in u.get("Attributes",[])}
        if a.get("email","").casefold()==email.casefold() and a.get("email_verified")=="true" and u.get("Enabled") is True and u.get("UserStatus") in {"CONFIRMED","EXTERNAL_PROVIDER"} and UUID.fullmatch(a.get("sub","")):
            matched.append(a["sub"])
    if len(matched)!=1:
        print("No unique confirmed and verified account. Finish Knovi sign-up and email verification first.");return 1
    sub=matched[0]
    if p.get("TestSubjects")==sub:
        print("PASS: selected account is already configured; billing remains disabled.");return 0
    print("PASS: one verified account found. Only that account will be selected. No sign-in details are printed.")
    if input("Account owner: type SELECT to prepare the disabled account-selection update: ")!="SELECT":
        print("Stopped.");return 1
    params=[{"ParameterKey":k,"ParameterValue":sub} if k=="TestSubjects" else {"ParameterKey":k,"ParameterValue":"false"} if k=="Enabled" else {"ParameterKey":k,"UsePreviousValue":True} for k in p]
    with tempfile.TemporaryDirectory() as d:
        f=Path(d)/"params.json";f.write_text(json.dumps(params));f.chmod(0o600)
        name="review-pilot-account-"+str(int(time.time()))
        aws("cloudformation","create-change-set","--stack-name",STACK,"--change-set-name",name,"--change-set-type","UPDATE","--use-previous-template","--capabilities","CAPABILITY_IAM","--parameters","file://"+str(f))
        aws("cloudformation","wait","change-set-create-complete","--stack-name",STACK,"--change-set-name",name)
        cs=aws("cloudformation","describe-change-set","--stack-name",STACK,"--change-set-name",name)
        changes=[(v["ResourceChange"].get("Action"),v["ResourceChange"].get("LogicalResourceId"),v["ResourceChange"].get("Replacement")) for v in cs.get("Changes",[])]
        if cs.get("Status")!="CREATE_COMPLETE" or cs.get("ExecutionStatus")!="AVAILABLE" or not changes or any(a!="Modify" or i not in {"ApiFunction","WebhookFunction","ApiUrl","WebhookUrl"} or r not in {"False",None} for a,i,r in changes):
            print("Unexpected change set; do not execute.");return 1
        actual={x["ParameterKey"]:x.get("ParameterValue") for x in cs.get("Parameters",[])}
        if actual.get("Enabled")!="false" or actual.get("TestSubjects")!=sub:
            print("Could not verify disabled configuration; do not execute.");return 1
        print("Reviewed resource changes:",", ".join(i for _,i,_ in changes))
        print("Change set:",name)
        print("It will modify only the selected pilot account, and billing will stay OFF.")
        if input("Account owner: type APPLY to apply this disabled update: ")!="APPLY":
            print("Prepared but not executed.");return 0
        if stack()!=p:
            print("Stack parameters changed since review. Stopped.");return 1
        aws("cloudformation","execute-change-set","--stack-name",STACK,"--change-set-name",name)
        aws("cloudformation","wait","stack-update-complete","--stack-name",STACK)
        if stack().get("TestSubjects")!=sub:
            print("Account selection could not be verified.");return 1
        print("PASS: pilot account selected; live billing remains disabled.")
        return 0
if __name__=="__main__":
    try: sys.exit(main())
    except Exception:
        print("Stopped: AWS request or disabled-stack validation failed. No secret values printed.")
        sys.exit(1)
