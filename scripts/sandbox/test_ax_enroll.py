"""Application enrollment never assumes ownership of platform or foreign resources."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from ax_enroll import Enrollment,RELEASE,OWNER


def plan():
    p=json.loads((Path(__file__).parent/'ax/plan.example.json').read_text());p['admin_kubeconfig']='/private/admin';return p


class Fake(Enrollment):
    def __init__(self):
        super().__init__(plan());self.objects={};self.saved={'owner':self.owner,'installation_uid':'installation','resources':{}};self.writes=[];self.profiles=[];self.shared_objects={};self.sentinel={'key':'keep-current'}
    def validate_native(self):return 'installation'
    def resources(self):return [{'apiVersion':'v1','kind':'Namespace','metadata':{'name':'abra-client','labels':{OWNER:self.owner}}}]
    def marker(self):return copy.deepcopy(self.saved)
    def save_marker(self,r):self.saved=copy.deepcopy(r)
    def get(self,kind,name,namespace=None):return copy.deepcopy(self.objects.get((kind.lower(),name,namespace)))
    def shared(self,value):return copy.deepcopy(self.shared_objects.get(value['metadata']['name']))
    def grant_native_access(self):pass
    def write_routine(self,*args):pass
    def k(self,*args,data=None):
        if args[:2]==('create','-f'):
            v=json.loads(data);v['metadata']['uid']='captured';self.objects[(v['kind'].lower(),v['metadata']['name'],v['metadata'].get('namespace'))]=v;self.writes.append(copy.deepcopy(v))
        elif 'wait' not in args:raise AssertionError(args)
        return b''
    def ate(self,*args):
        if args[1]=='actor-templates':return json.dumps({'actorTemplates':self.profiles}).encode()
        if args[0]=='create':
            v=json.loads(Path(args[-1]).read_text());v['metadata']['uid']='profile';self.profiles.append(v);self.writes.append(copy.deepcopy(v));return b''
        return json.dumps(self.profiles[0]).encode()
    def ax(self,*args):
        v=json.loads(Path(args[-1]).read_text());self.shared_objects[v['metadata']['name']]=v;self.writes.append(copy.deepcopy(v))


class Tests(unittest.TestCase):
    def test_repeat_and_conflict_preserve_sentinels(self):
        with tempfile.TemporaryDirectory() as root:
            state=Path(root)/'routine';s=Fake();s.enroll(state);before=copy.deepcopy(s.writes);sentinel=copy.deepcopy(s.sentinel)
            s.enroll(state);self.assertEqual(s.writes,before);self.assertEqual(s.sentinel,sentinel)
            s.objects[('namespace','abra-client',None)]['metadata']['uid']='replacement'
            with self.assertRaisesRegex(ValueError,'conflict'):s.enroll(state)
            self.assertEqual(s.writes,before)
    def test_foreign_resource_refused_before_any_write(self):
        with tempfile.TemporaryDirectory() as root:
            s=Fake();s.objects[('namespace','abra-client',None)]={'metadata':{'name':'abra-client','uid':'foreign','labels':{}}}
            with self.assertRaisesRegex(ValueError,'conflict'):s.enroll(Path(root)/'routine')
            self.assertEqual(s.writes,[])
    def test_release_and_guest_key_rejection(self):
        for field in ['release','providers','profile']:
            p=plan()
            if field=='release':p[field]={}
            elif field=='providers':next(iter(p[field].values()))['settings']['apiKey']='private'
            else:p[field]['snapshotConfig']['preferredFidelity']='SNAPSHOT_FIDELITY_ROOTFS'
            with self.assertRaises(ValueError):Enrollment(p)


if __name__=='__main__':unittest.main()
