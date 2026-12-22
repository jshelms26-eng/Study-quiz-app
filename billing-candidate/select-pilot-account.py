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

def review_changes(cs):
    """Accept only in-place environment edits and their exact ARN dependency warnings."""
    if cs.get("Status")!="CREATE_COMPLETE" or cs.get("ExecutionStatus")!="AVAILABLE":
        return False
    entries=[v.get("ResourceChange",{}) for v in cs.get("Changes",[])]
    by_id={v.get("LogicalResourceId"):v for v in entries}
    functions={"ApiFunction","WebhookFunction"}
    urls={"ApiUrl":"ApiFunction","WebhookUrl":"WebhookFunction"}
    if not entries or len(by_id)!=len(entries) or not functions.issubset(by_id) or set(by_id)-functions-set(urls):
        return False
    for resource,v in by_id.items():
        if v.get("Action")!="Modify" or set(v.get("Scope",[]))!={"Properties"} or not v.get("Details"):
            return False
        if resource in functions:
            if v.get("ResourceType")!="AWS::Lambda::Function" or v.get("Replacement")!="False":
                return False
            found_subject=False
            for d in v["Details"]:
                t=d.get("Target",{})
                if t.get("Attribute")!="Properties" or t.get("Name")!="Environment" or t.get("RequiresRecreation")!="Never":
                    return False
                if d.get("ChangeSource")=="ParameterReference" and d.get("Evaluation")=="Static" and d.get("CausingEntity")=="TestSubjects":
                    found_subject=True
                elif not (d.get("ChangeSource")=="DirectModification" and d.get("Evaluation")=="Dynamic"):
                    return False
            if not found_subject:
                return False
        else:
            if v.get("ResourceType")!="AWS::Lambda::Url" or v.get("Replacement") not in {"Conditional","False"}:
                return False
            for d in v["Details"]:
                t=d.get("Target",{})
                if not (t.get("Attribute")=="Properties" and t.get("Name")=="TargetFunctionArn" and t.get("RequiresRecreation")=="Always" and d.get("Evaluation")=="Dynamic" and d.get("ChangeSource")=="ResourceAttribute" and d.get("CausingEntity")==urls[resource]+".Arn"):
                    return False
    return True

def physical_ids():
    resources=aws("cloudformation","describe-stack-resources","--stack-name",STACK)["StackResources"]
    expected={"ApiFunction","WebhookFunction","ApiUrl","WebhookUrl"}
    ids={x["LogicalResourceId"]:x.get("PhysicalResourceId") for x in resources if x["LogicalResourceId"] in expected}
    if set(ids)!=expected or not all(ids.values()):
        raise ValueError("Could not verify existing resource identities")
    return ids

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
        if not review_changes(cs):
            print("Unexpected change set; do not execute.");return 1
        actual={x["ParameterKey"]:x.get("ParameterValue") for x in cs.get("Parameters",[])}
        expected={**p,"Enabled":"false","TestSubjects":sub}
        if actual!=expected:
            print("Could not verify disabled configuration; do not execute.");return 1
        print("Reviewed resource changes:",", ".join(i for _,i,_ in changes))
        before_ids=physical_ids()
        print("Reviewed URL warnings: unchanged Lambda ARN dependencies only.")
        print("Change set:",name)
        print("It will modify only the selected pilot account, and billing will stay OFF.")
        if input("Account owner: type APPLY to apply this disabled update: ")!="APPLY":
            print("Prepared but not executed.");return 0
        if stack()!=p or physical_ids()!=before_ids:
            print("Stack parameters changed since review. Stopped.");return 1
        aws("cloudformation","execute-change-set","--stack-name",STACK,"--change-set-name",name)
        aws("cloudformation","wait","stack-update-complete","--stack-name",STACK)
        if stack()!=expected or physical_ids()!=before_ids:
            print("Account selection or resource identities could not be verified. Keep billing disabled.");return 1
        print("PASS: pilot account selected; live billing remains disabled.")
        return 0
if __name__=="__main__":
    try: sys.exit(main())
    except Exception:
        print("Stopped: AWS request or disabled-stack validation failed. No secret values printed.")
        sys.exit(1)
