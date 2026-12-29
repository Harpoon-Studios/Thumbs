"""Publish THUMBS to the explicitly supplied AWS profile and region."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import uuid

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--profile', required=True)
parser.add_argument('--region', required=True)
parser.add_argument('--turn-key-id', required=True)
parser.add_argument('--turn-parameter', default='/thumbs/cloudflare/turn-token')
parser.add_argument('--name', default='thumbs')
args = parser.parse_args()
env = {**os.environ, 'AWS_PROFILE': args.profile, 'AWS_REGION': args.region, 'AWS_PAGER': ''}

def aws(*command):
    return subprocess.check_output(
        ['aws', *command, '--profile', args.profile, '--region', args.region],
        env=env, cwd=root, text=True
    )

def deploy(name, template, *params):
    command = ['cloudformation', 'deploy', '--stack-name', name, '--template-file', str(template),
               '--capabilities', 'CAPABILITY_IAM', '--no-fail-on-empty-changeset']
    if params:
        command.extend(['--parameter-overrides', *params])
    print(aws(*command))
    outputs = json.loads(aws('cloudformation', 'describe-stacks', '--stack-name', name))
    return {item['OutputKey']: item['OutputValue'] for item in outputs['Stacks'][0]['Outputs']}

def run():
    account = json.loads(aws('sts', 'get-caller-identity'))['Account']
    print(f'Deploying {args.name} to {account} in {args.region}')
    subprocess.run(['npm','run','build:server'], cwd=root, check=True)
    parameter = json.loads(aws('ssm','get-parameter','--name',args.turn_parameter,
                               '--query','Parameter.{Type:Type}'))
    if parameter['Type'] != 'SecureString':
        raise SystemExit('Expected a SecureString parameter for the TURN token')
    with tempfile.TemporaryDirectory() as folder:
        bucket = 'thumbs-artifacts-'+uuid.uuid4().hex
        aws('s3','mb','s3://'+bucket)
        try:
            template = Path(folder)/'stack.yaml'
            aws('cloudformation','package','--template-file','infra/stack.yaml',
                '--s3-bucket',bucket,'--output-template-file',str(template))
            site = deploy(args.name, template, 'TurnKeyId='+args.turn_key_id,
                          'TurnParameter='+args.turn_parameter)
        finally:
            aws('s3','rb','s3://'+bucket,'--force')
        subprocess.run(['npm','run','build'],cwd=root,check=True,
                       env={**env,'VITE_SIGNAL_URL':site['SignalUrl']})
        archive = shutil.make_archive(str(Path(folder)/'client'),'zip',root/'apps/client/dist')
        branch = ['--app-id',site['AppId'],'--branch-name','play']
        job = json.loads(aws('amplify','create-deployment',*branch))
        with open(archive,'rb') as data:
            request = urllib.request.Request(job['zipUploadUrl'],data=data.read(),method='PUT')
            urllib.request.urlopen(request,timeout=90).close()
        aws('amplify','start-deployment',*branch,'--job-id',job['jobId'])
        print('Deployment started:',site['SiteUrl'], 'job', job['jobId'])

if __name__ == '__main__':
    run()
