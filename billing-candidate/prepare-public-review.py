#!/usr/bin/env python3
"""Prepare an owner-reviewed public-capable artifact, leaving release mode in pilot."""
import hashlib,json,re,subprocess,tempfile,time,zipfile
from pathlib import Path
REGION="us-east-2"
STACK="knovi-billing-production-candidate"
BASE=Path(__file__).resolve().parent
OLD={"core.mjs":"bf4d472ebdde1cab568cf69c7f723c722b74aa2d69b1f7a3c5da0cd52f96e66e","lambda.mjs":"0cae8ed4dd8b8581dadbc7d60afb2b97c9602ed975ef022db42cb0bd798e652e"}
def aws(*args):
    raw=subprocess.check_output(["aws",*args,"--region",REGION,"--output","json","--no-cli-pager"],text=True,stderr=subprocess.DEVNULL)
    return json.loads(raw) if raw.strip() else {}
def digest(data):return hashlib.sha256(data).hexdigest()
def stack():
    s=aws("cloudformation","describe-stacks","--stack-name",STACK)["Stacks"][0]
    p={x["ParameterKey"]:x["ParameterValue"] for x in s["Parameters"]}
    if not(s["StackStatus"]=="UPDATE_COMPLETE" and p.get("BillingMode")=="live" and p.get("CreateRoutes")=="true" and p.get("Rollout","pilot")=="pilot" and p.get("Origin")=="https://studyknovi.app" and re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}",p.get("TestSubjects","")) and re.fullmatch(r"disabled-pilot/[a-f0-9]{64}\.zip",p.get("ArtifactKey",""))):
        raise ValueError("Expected reviewed one-account pilot")
    return p
def patch_template(template):
    if not isinstance(template,dict) or "Rollout" in template["Parameters"]:
        raise ValueError("Template already has rollout gate or unexpected format")
    template["Parameters"]["Rollout"]={"Type":"String","Default":"pilot","AllowedValues":["pilot","public"],"Description":"Explicit owner-approved release mode; pilot is default."}
    meta=template.setdefault("Metadata",{})
    meta.setdefault("AWSToolsMetrics",{})["AWSAgentToolkit"]="aws-cloudformation@3"
    for resource in ("ApiFunction","WebhookFunction"):
        r=template["Resources"][resource]
        v=r["Properties"]["Environment"]["Variables"]
        if r["Type"]!="AWS::Lambda::Function" or v.get("KNOVI_BILLING_TEST_SUBJECTS")!={"Ref":"TestSubjects"} or v.get("KNOVI_BILLING_ENABLED")!={"Ref":"Enabled"} or r["Properties"]["Code"].get("S3Key")!={"Ref":"ArtifactKey"} or "KNOVI_BILLING_ROLLOUT" in v:
            raise ValueError("Unexpected Lambda wiring")
        v["KNOVI_BILLING_ROLLOUT"]={"Ref":"Rollout"}
        r.setdefault("Metadata",{}).setdefault("com.aws.cloudformation.Context",{})["why"]="Explicit rollout gate preserves the owner-approved restricted pilot by default."
    return template
def main():
    subprocess.run(["node","--test","core.test.mjs","repository.test.mjs"],cwd=BASE,check=True)
    subprocess.run(["node","--check","lambda.mjs"],cwd=BASE,check=True)
    p=stack()
    if input("Account owner: approve preparing one private artifact and review-only change set (small S3 costs may apply)? Type PREPARE: ")!="PREPARE":
        print("Stopped; no cloud writes.");return 1
    account=aws("sts","get-caller-identity")["Account"]
    bucket=p["ArtifactBucket"]
    block=aws("s3api","get-public-access-block","--bucket",bucket,"--expected-bucket-owner",account)["PublicAccessBlockConfiguration"]
    if not all(block.get(k) is True for k in ("BlockPublicAcls","IgnorePublicAcls","BlockPublicPolicy","RestrictPublicBuckets")):
        raise ValueError("Artifact bucket is not verified private")
    body=aws("cloudformation","get-template","--stack-name",STACK,"--template-stage","Original")["TemplateBody"]
    template=patch_template(json.loads(body) if isinstance(body,str) else body)
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp);old=tmp/"old.zip";new=tmp/"new.zip";tf=tmp/"template.json";pf=tmp/"parameters.json"
        aws("s3api","get-object","--bucket",bucket,"--key",p["ArtifactKey"],"--expected-bucket-owner",account,str(old))
        if digest(old.read_bytes())!=p["ArtifactKey"].split("/")[-1].removesuffix(".zip"):
            raise ValueError("Deployed artifact checksum mismatch")
        with zipfile.ZipFile(old) as src,zipfile.ZipFile(new,"w") as dst:
            names=src.namelist()
            for name,sha in OLD.items():
                if names.count(name)!=1 or digest(src.read(name))!=sha:
                    raise ValueError("Deployed source differs from reviewed baseline")
            for info in src.infolist():
                data=(BASE/info.filename).read_bytes() if info.filename in OLD else src.read(info)
                dst.writestr(info,data)
        key="disabled-pilot/"+digest(new.read_bytes())+".zip"
        tf.write_text(json.dumps(template))
        if tf.stat().st_size>51200: raise ValueError("Template exceeds inline limit")
        aws("cloudformation","validate-template","--template-body","file://"+str(tf))
        if stack()!=p: raise ValueError("Stack changed since review")
        params=[{"ParameterKey":k,"ParameterValue":key} if k=="ArtifactKey" else {"ParameterKey":k,"UsePreviousValue":True} for k in p]
        params.append({"ParameterKey":"Rollout","ParameterValue":"pilot"})
        pf.write_text(json.dumps(params));pf.chmod(0o600)
        aws("s3api","put-object","--bucket",bucket,"--key",key,"--body",str(new),"--expected-bucket-owner",account)
        name="review-public-capable-pilot-"+str(int(time.time()))
        aws("cloudformation","create-change-set","--stack-name",STACK,"--change-set-name",name,"--change-set-type","UPDATE","--template-body","file://"+str(tf),"--capabilities","CAPABILITY_IAM","--parameters","file://"+str(pf))
        aws("cloudformation","wait","change-set-create-complete","--stack-name",STACK,"--change-set-name",name)
        c=aws("cloudformation","describe-change-set","--stack-name",STACK,"--change-set-name",name)
        actual={x["ParameterKey"]:x.get("ParameterValue") for x in c.get("Parameters",[])}
        if actual!={**p,"ArtifactKey":key,"Rollout":"pilot"}:
            raise ValueError("Unexpected proposed parameter values")
        changes=[v["ResourceChange"] for v in c.get("Changes",[])]
        allowed={"ApiFunction","WebhookFunction","ApiUrl","WebhookUrl"}
        if c.get("Status")!="CREATE_COMPLETE" or c.get("ExecutionStatus")!="AVAILABLE" or not changes or any(x.get("Action")!="Modify" or x.get("LogicalResourceId") not in allowed or x.get("Replacement")=="True" for x in changes):
            raise ValueError("Unexpected resource changes")
        print("Review change set: "+name)
        for x in changes: print(x["LogicalResourceId"],x["Action"],x.get("Replacement"))
        print("PASS: public-capable artifact prepared; rollout remains pilot; no update executed.")
    return 0
if __name__=="__main__":
    try: raise SystemExit(main())
    except Exception:
        print("Stopped safely. Review AWS permissions, baseline or template; no change set was executed.")
        raise SystemExit(1)
