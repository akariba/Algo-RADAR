"""Contract tests for the standalone research UI, without a network or brokerage."""
import re
import unittest
from urllib.parse import urljoin

from run_desk import make_app


class ContraluneTest(unittest.TestCase):
    def setUp(self):
        self.app = make_app()
        self.client = self.app.test_client()

    def test_ui_and_assets_share_desk_access(self):
        with self.client.get('/research/desk/world', follow_redirects=True) as r:
            self.assertEqual(r.status_code, 200)
            self.assertIn('Contralune', r.text)
            self.assertIn("default-src 'self'", r.headers['Content-Security-Policy'])
            path = r.request.path
            paths = set(re.findall(r'(?:src|href)="([^"]+)"', r.text))
        self.assertIn('earth.webp', paths)
        self.assertIn('research.js', paths)
        for file in paths | {'chevron.svg', 'LICENSES.txt'}:
            self.assertNotIn('://', file)
            with self.client.get(urljoin(path, file)) as asset:
                self.assertEqual(asset.status_code, 200, file)
                self.assertGreater(len(asset.data), 0)
        self.app.config['SYBIL_RESEARCH_AUTH'] = lambda: False
        for url in ('/research/desk/world', path, urljoin(path, 'data.js')):
            self.assertEqual(self.client.get(url).status_code, 403)

    def test_no_remote_access(self):
        self.assertEqual(self.client.get('/research/desk/world',
            environ_base={'REMOTE_ADDR':'192.0.2.1'}).status_code, 403)
