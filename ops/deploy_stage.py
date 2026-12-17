"""Ohio-only, staging-only release from a reviewed checkout. Defaults to read-only checks."""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time
import urllib.request

from build_staging import ROOT, BASELINE, validate_config

STACK = 'estudioso-stage'
FUNCTION = 'estudioso-stage-backend'
TABLE = 'estudioso-stage-credits'
REGION = 'us-east-2'


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def verify_table(table):
    keys = {k['KeyType']: k['AttributeName'] for k in table['KeySchema']}
    types = {a['AttributeName']: a['AttributeType'] for a in table['AttributeDefinitions']}
    require(table['TableStatus'] == 'ACTIVE' and table['TableName'] == TABLE and
            keys == {'HASH': 'userId', 'RANGE': 'recordType'} and
            all(types.get(key) == 'S' for key in keys.values()), 'Incorrect staging credit schema or status.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', default='estudioso')
    parser.add_argument('--account', required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()

    def git(*cmd):
        return subprocess.check_output(['git', *cmd], cwd=ROOT, text=True).strip()

    def aws(*cmd):
        result = subprocess.check_output(['aws', '--profile', args.profile, '--region', REGION,
            '--no-cli-pager', '--output', 'json', *cmd], cwd=ROOT, text=True)
        return json.loads(result or '{}')

    require(re.fullmatch(r'[0-9]{12}', args.account), 'Expected a 12-digit AWS account.')
    require(re.fullmatch('[a-f0-9]{40}', args.commit) and git('rev-parse', 'HEAD') == args.commit and
            not git('status', '--porcelain'), 'Use a clean checkout of the approved commit.')
    require(aws('sts', 'get-caller-identity')['Account'] == args.account, 'Account mismatch.')
    verify_table(aws('dynamodb', 'describe-table', '--table-name', TABLE)['Table'])
    template = ROOT / 'ops/staging-stack.yaml'
    aws('cloudformation', 'validate-template', '--template-body', 'file://' + str(template))
    print('Account, source, table and template checked.')
    if not args.apply:
        return
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        def build(config, name):
            path = tmp / (name + '.json')
            path.write_text(json.dumps(validate_config(config)), encoding='utf-8')
            dest = tmp / name
            subprocess.run([sys.executable, str(ROOT/'ops/build_staging.py'), '--config', str(path),
                            '--output', str(dest)], check=True, cwd=ROOT)
            return dest

        build(json.loads((ROOT/'ops/staging.example.json').read_text()), 'preflight')
        # Create only. Never run a stack update that could roll back deployed code to the stub.
        stacks = aws('cloudformation','list-stacks','--query',
                     "StackSummaries[?StackName=='estudioso-stage' && StackStatus!='DELETE_COMPLETE']")
        if not stacks:
            aws('cloudformation','create-stack','--stack-name',STACK,'--template-body','file://'+str(template),
                '--capabilities','CAPABILITY_IAM','--tags','Key=Project,Value=EstudiosoStage')
            aws('cloudformation','wait','stack-create-complete','--stack-name',STACK)
        stack = aws('cloudformation','describe-stacks','--stack-name',STACK)['Stacks'][0]
        require(stack['StackStatus']=='CREATE_COMPLETE' and
                {'Key':'Project','Value':'EstudiosoStage'} in stack.get('Tags',[]), 'Unrecognized or incomplete stack.')
        out = {v['OutputKey']:v['OutputValue'] for v in stack['Outputs']}
        config = validate_config({key:out[key] for key in BASELINE})
        require(config['creditTable']==TABLE and config['userTable']=='estudioso-stage-records',
                'Unexpected staging tables.')
        resources = {x['LogicalResourceId']:x['PhysicalResourceId'] for x in
                     aws('cloudformation','list-stack-resources','--stack-name',STACK)['StackResourceSummaries']}
        require(resources['Backend']==FUNCTION and resources['Students']==config['userPoolId'] and
                resources['Identities']==config['identityPoolId'] and resources['Browser']==config['appClientId'],
                'Staging resource mismatch.')
        app = aws('amplify','get-app','--app-id',out['appId'],'--query','app.{name:name,domain:defaultDomain,arn:appArn}')
        require(app['name']==STACK and resources['Web'] in (app['arn'],out['appId']) and
                out['site']=='https://stage.'+app['domain']+'/', 'Unexpected Amplify destination.')
        target = ['--function-name',FUNCTION]
        url = aws('lambda','get-function-url-config',*target)
        require(url['FunctionUrl']==config['lambdaUrl'] and url['AuthType']=='AWS_IAM' and
                url['Cors']['AllowOrigins']==[out['site'].rstrip('/')], 'Unexpected URL or CORS.')
        def details():
            return aws('lambda','get-function-configuration',*target,'--query',
                       '{revision:RevisionId,hash:CodeSha256,role:Role,runtime:Runtime,handler:Handler,state:State}')
        current = details()
        require(current['role'].endswith('/'+resources['Runtime']) and current['runtime']=='nodejs26.x'
                and current['handler']=='index.handler' and current['state']=='Active','Unexpected Lambda configuration.')
        package = build(config, 'candidate')
        backend = package/'backend.zip'
        checksum = base64.b64encode(hashlib.sha256(backend.read_bytes()).digest()).decode()
        if current['hash'] != checksum:
            aws('lambda','update-function-code',*target,'--revision-id',current['revision'],
                '--zip-file','fileb://'+str(backend),'--query','CodeSha256')
            aws('lambda','wait','function-updated-v2',*target)
        require(details()['hash']==checksum,'Lambda verification failed.')
        branch = ['--app-id',out['appId'],'--branch-name','stage']
        job = aws('amplify','create-deployment',*branch)
        # Never print the temporary upload URL or follow redirects.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args):
                return None
        request = urllib.request.Request(job['zipUploadUrl'], data=(package/'frontend.zip').read_bytes(),
                                         method='PUT', headers={'Content-Type':'application/zip'})
        try:
            with urllib.request.build_opener(NoRedirect).open(request,timeout=60) as response:
                require(response.status==200,'Frontend upload failed.')
        except OSError:
            raise SystemExit('Amplify upload failed. Check AWS connectivity.') from None
        aws('amplify','start-deployment',*branch,'--job-id',job['jobId'])
        for _ in range(90):
            status = aws('amplify','get-job',*branch,'--job-id',job['jobId'],'--query','job.summary.status')
            if status=='SUCCEED':
                print('Staging URL:',out['site'])
                print('Use a staging test account. AI generation requires a separate staging GROQ_API_KEY.')
                return
            require(status not in ('FAILED','CANCELLED'),'Staging hosting job failed.')
            time.sleep(5)
        raise SystemExit('Check the pending staging job in Amplify.')


if __name__=='__main__':
    main()
