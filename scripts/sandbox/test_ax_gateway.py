"""Private gateway recovery and single-token-writer contracts."""
import json
from pathlib import Path
import ssl
import tempfile
import unittest
from ax_gateway import Gateway,IMAGE

class Tests(unittest.TestCase):
    def test_single_process_private_persistence_and_strict_tls(self):
        with tempfile.TemporaryDirectory() as root:
            g=Gateway('/private/admin',Path(root));g.initialize('chatgpt/explicit-model')
            resources=g.manifests();deployment=next(x for x in resources if x['kind']=='Deployment');spec=deployment['spec'];container=spec['template']['spec']['containers'][0]
            self.assertEqual(spec['strategy'],{'type':'Recreate'});self.assertEqual(spec['replicas'],0)
            self.assertEqual(container['image'],IMAGE);self.assertEqual(container['args'][-2:],['--num_workers','1'])
            self.assertFalse(spec['template']['spec']['automountServiceAccountToken'])
            self.assertTrue(any(x.get('persistentVolumeClaim',{}).get('claimName')=='chatgpt-login' for x in spec['template']['spec']['volumes']))
            context=ssl.create_default_context(cafile=str(g.state/'tls/ca.pem'));self.assertEqual(context.verify_mode,ssl.CERT_REQUIRED)
            from credential_material import command
            self.assertIn(b'OK',command(['openssl','verify','-x509_strict','-CAfile',str(g.state/'tls/ca.pem'),'-verify_hostname','litellm.abra-model.svc.cluster.local',str(g.state/'tls/server.crt')]))
            with self.assertRaises(ValueError):g.initialize('chatgpt/another-model')
    def test_foreign_resources_and_key_replacement_refused(self):
        with tempfile.TemporaryDirectory() as root:
            g=Gateway('/private/admin',Path(root));g.get=lambda *_:{'metadata':{'labels':{'abra.code/owner':'foreign'}}}
            with self.assertRaisesRegex(ValueError,'ownership'):g.own('secret','existing')
            g.get=lambda *_:{'metadata':{'labels':{'abra.code/owner':g.owner}},'data':{'key':'b2xk'}}
            with self.assertRaisesRegex(ValueError,'conflicts'):g.apply_new({'kind':'Secret','metadata':{'name':'existing'},'stringData':{'key':'new'}})

if __name__=='__main__':unittest.main()
