#!/usr/bin/env python3
"""Prepare an explicit public activation change set; never executes it."""
import json,re,subprocess,tempfile,time
from pathlib import Path
REGION="us-east-2"
STACK="knovi-billing-production-candidate"
def aws(*args):
    raw=subprocess.check_output(["aws",*args,"--region",REGION,"--output","json","--no-cli-pager"],text=True,stderr=subprocess.DEVNULL)
    return json.loads(raw) if raw.strip() else {}
def stack():
    s=aws("cloudformation","describe-stacks","--stack-name",STACK)["Stacks"][0]
    p={x["ParameterKey"]:x["ParameterValue"] for x in s["Parameters"]}
    if not(s["StackStatus"]=="UPDATE_COMPLETE" and p.get("BillingMode")=="live" and p.get("Enabled")=="true" and p.get("Rollout")=="pilot" and p.get("Origin")=="https://studyknovi.app" and p.get("CreateRoutes")=="true" and re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}",p.get("TestSubjects",""))):
        raise ValueError("Expected deployed public-capable, single-account pilot")
    return p
def inspect(c):
    allowed={"ApiFunction":"AWS::Lambda::Function","WebhookFunction":"AWS::Lambda::Function","ApiUrl":"AWS::Lambda::Url","WebhookUrl":"AWS::Lambda::Url"}
    funcs={"ApiFunction","WebhookFunction"}
    changes=[v["ResourceChange"] for v in c.get("Changes",[])]
    if c.get("Status")!="CREATE_COMPLETE" or c.get("ExecutionStatus")!="AVAILABLE" or not funcs.issubset({v.get("LogicalResourceId") for v in changes}):
        return False
    for v in changes:
        i=v.get("LogicalResourceId")
        if i not in allowed or v.get("ResourceType")!=allowed[i] or v.get("Action")!="Modify" or set(v.get("Scope",[]))!={"Properties"} or not v.get("Details"):
            return False
        if i in funcs:
            if v.get("Replacement")!="False":return False
            found=False
            for d in v["Details"]:
                t=d.get("Target",{})
                if t.get("Name")!="Environment" or t.get("RequiresRecreation")!="Never":return False
                if d.get("ChangeSource")=="ParameterReference" and d.get("CausingEntity")=="Rollout" and d.get("Evaluation")=="Static":found=True
                elif not(d.get("ChangeSource")=="DirectModification" and d.get("Evaluation")=="Dynamic"):return False
            if not found:return False
        else:
            f={"ApiUrl":"ApiFunction","WebhookUrl":"WebhookFunction"}[i]
            if v.get("Replacement")!="Conditional":return False
            for d in v["Details"]:
                t=d.get("Target",{})
                if not(t.get("Name")=="TargetFunctionArn" and t.get("RequiresRecreation")=="Always" and d.get("CausingEntity")==f+".Arn" and d.get("ChangeSource")=="ResourceAttribute" and d.get("Evaluation")=="Dynamic"):return False
    return True
def main():
    p=stack()
    print("Public rollout permits authenticated, verified production accounts to subscribe. Existing pilot is still restricted.")
    print("Owner must verify real sandbox purchase, signed webhook, grant, cancellation, failed payment and duplicate delivery; approve subscription/privacy wording, tax/refund policy and operational monitoring. Never test with real payment details in live mode.")
    if input("Account owner: if every prerequisite is verified and public release is authorized, type PUBLIC-REVIEW: ")!="PUBLIC-REVIEW":
        print("Stopped.");return 1
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/"params.json"
        params=[{"ParameterKey":k,"ParameterValue":"public"} if k=="Rollout" else {"ParameterKey":k,"UsePreviousValue":True} for k in p]
        path.write_text(json.dumps(params));path.chmod(0o600)
        if stack()!=p:raise ValueError("Stack changed")
        name="review-public-billing-"+str(int(time.time()))
        aws("cloudformation","create-change-set","--stack-name",STACK,"--change-set-name",name,"--change-set-type","UPDATE","--use-previous-template","--capabilities","CAPABILITY_IAM","--parameters","file://"+str(path))
        aws("cloudformation","wait","change-set-create-complete","--stack-name",STACK,"--change-set-name",name)
        c=aws("cloudformation","describe-change-set","--stack-name",STACK,"--change-set-name",name)
        q={x["ParameterKey"]:x.get("ParameterValue") for x in c.get("Parameters",[])}
        if q!={**p,"Rollout":"public"} or not inspect(c):
            raise ValueError("Unexpected rollout change; do not execute")
        print("PASS: reviewed public activation proposal only: "+name)
        print("No change set executed. Account owner must approve the exact change set; merge reviewed frontend only after deployment checks.")
    return 0
if __name__=="__main__":
    try:raise SystemExit(main())
    except Exception:
        print("Stopped safely; public billing not activated.")
        raise SystemExit(1)
