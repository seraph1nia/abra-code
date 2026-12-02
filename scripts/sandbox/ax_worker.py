#!/usr/bin/env python3
"""Publish the Abra worker to AX's documented local registry, without installing a platform."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import uuid
from credential_material import command

REPO = Path(__file__).resolve().parents[2]
RELEASE = json.loads((REPO/'packages/runtime/src/sandbox/ax-release.json').read_text())
REGISTRY = 'registry:2@sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373'


def registry():
    listed = command(['docker','ps','-a','--filter','name=^/kind-registry$','--format','{{.ID}}']).decode().strip()
    if listed:
        value = json.loads(command(['docker','inspect','kind-registry']))[0]
        if value['Config']['Image'] not in (REGISTRY, 'registry:2') or value['HostConfig']['PortBindings'] != {'5000/tcp':[{'HostIp':'127.0.0.1','HostPort':'5001'}]} or value['State']['Status'] != 'running':
            raise ValueError('Existing kind-registry conflicts or is stopped; inspect it explicitly without replacement')
    else:
        command(['docker','run','-d','--restart=unless-stopped','--label','io.abracode.owner=ax-local','-p','127.0.0.1:5001:5000','--name','kind-registry',REGISTRY])
    image=json.loads(command(['docker','image','inspect',value['Image']]))[0] if listed else None
    if image and not any(d.endswith(REGISTRY.split('@')[1]) for d in image.get('RepoDigests',[])):raise ValueError('Existing local registry image digest conflicts with the qualified registry')
    network = json.loads(command(['docker','network','inspect','kind']))[0]
    if not any(c['Name']=='kind-registry' for c in network.get('Containers',{}).values()):
        command(['docker','network','connect','kind','kind-registry'])


def publish(run, tag):
    if not re.fullmatch(r'localhost:5001/abra-worker:[a-z0-9][a-z0-9.-]{0,80}',tag): raise ValueError('Use a task-owned localhost:5001/abra-worker tag')
    base=tag+'-base'
    run('worker-build',['docker','build','-f','scripts/sandbox/worker/Dockerfile','-t',base,'.'])
    run('worker-runner',['docker','build','-f','scripts/sandbox/ax/worker.Dockerfile','--build-arg','AX_RUNNER_IMAGE='+RELEASE['runner_image'],'--build-arg','ABRA_WORKER_IMAGE='+base,'-t',tag,'.'])
    pushed=run('worker-push',['docker','push',tag])
    match=re.search(r'digest: (sha256:[a-f0-9]{64})',pushed)
    if not match: raise ValueError('Registry did not confirm an immutable worker digest')
    return tag.split(':',1)[0]+':5001/abra-worker@'+match[1]


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--tag',default='localhost:5001/abra-worker:abra-'+uuid.uuid4().hex[:12]);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    registry()
    def run(name,argv):
        result=subprocess.run(argv,cwd=REPO,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,check=True)
        print(name+' completed',flush=True)
        return result.stdout
    image=publish(run,args.tag)
    args.output.write_text(json.dumps({'worker_image':image,'runner_image':RELEASE['runner_image']},indent=2)+'\n')
    print(image)


if __name__=='__main__': main()
