import unittest
from sybil_research.reconcile import reconcile

class CrossFeed(unittest.TestCase):
    def setUp(self):
        self.kw = dict(symbol='SPY', start='2026-01-05T14:30:00Z', session_type='regular',
            session_open='2026-01-05T14:30:00Z', session_close='2026-01-05T21:00:00Z',
            cutoff='2026-01-05T14:31:30Z')
        self.p = dict(symbol='SPY',provider='massive',basis='raw',session_type='regular',
          currency='USD',start=self.kw['start'],end='2026-01-05T14:31:00Z',seen='2026-01-05T14:31:15Z',
          listing_id='US_SPY', close=100,feed='sip')
        self.b = dict(self.p,provider='alpaca')
    def test_strict_limits(self):
        for price,status in [(100.01,'ok'),(100.04,'warn'),(100.05,'warn'),(100.06,'block'),(50,'block')]:
            r=reconcile([self.p],[dict(self.b,close=price)],**self.kw)
            self.assertEqual(status,r['status'])
            self.assertEqual(None if status=='block' else self.p,r['primary'])
        self.assertEqual('warn',reconcile([dict(self.p,close=20)],[dict(self.b,close=20.02)],**self.kw)['status'])
    def test_basis_and_venue(self):
        for patch in [dict(session_type='early_close'),dict(basis='split'),dict(feed='iex'),dict(currency='EUR'),
                      dict(start='2026-01-05T14:29:00Z'),dict(close=float('nan')),dict(action_conflict=True),
                      dict(listing_id='other'),dict(provider='massive')]:
            self.assertEqual('block',reconcile([self.p],[dict(self.b,**patch)],**self.kw)['status'])
    def test_revision(self):
        rows=[self.p,dict(self.p,seen='2026-01-05T14:31:31Z',close=95)]
        self.assertEqual('ok',reconcile(rows,[self.b],**self.kw)['status'])
        self.kw.update(cutoff='2026-01-05T14:31:32Z')
        self.assertEqual('block',reconcile(rows,[self.b],**self.kw)['status'])
    def test_missing_and_stale(self):
        self.assertEqual('warn',reconcile([self.p],[],**self.kw)['status'])
        self.assertIsNone(reconcile([],[self.b],**self.kw)['primary'])
        self.kw.update(cutoff='2026-01-05T14:34:30Z')
        self.assertEqual('block',reconcile([self.p],[self.b],**self.kw)['status'])
    def test_close(self):
        self.kw.update(session_close='2026-01-05T14:30:00Z',session_type='early_close')
        self.assertEqual('outside_session',reconcile([self.p],[self.b],**self.kw)['reason'])

