import hashlib
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from review_historical_media import review_rows,validate_decisions,gallery,Invalid

def candidate(i, digest, *, uc=False, kind='players', width=150, name='Jugador'):
    return {'kind':kind,'id':i,'names':[name],'uc':uc,'state':'downloaded-review','sha256':hashlib.sha256(digest).hexdigest(),'width':width,'height':150,'filename':str(i)+'.png'}

def approved(r):
    return {'kind':r['kind'],'id':r['id'],'sha256':r['sha256'],'decision':'approve',
            'identityReviewed':True,'qualityReviewed':True,'rightsReviewed':True,'rightsReference':'Licencia comprobada'}

def document(*entries):
    return {'schemaVersion':1,'provider':'API-Football','decisions':list(entries)}

class TestHistoricalMediaReview(unittest.TestCase):
    def setUp(self):
        self.rows=review_rows([candidate(1,b'a',uc=True),candidate(2,b'b'),candidate(3,b'b'),candidate(4,b'c',width=20),candidate(5,b'd',kind='teams')])
        self.by_id={r['id']:r for r in self.rows}

    def test_priority_and_duplicates(self):
        self.assertEqual(self.rows[0]['id'],1)
        self.assertEqual(self.by_id[2]['duplicateCount'],2)
        self.assertTrue(self.by_id[4]['small'])
        self.assertEqual(self.by_id[5]['duplicateCount'],1)

    def test_decision_validation(self):
        one=approved(self.by_id[1])
        no=approved(self.by_id[2]);no['decision']='reject'
        self.assertEqual(validate_decisions(document(one,no),self.rows),{'approved':1,'rejected':1,'pending':3})
        for item in (approved(self.by_id[2]),approved(self.by_id[4]),dict(one,sha256='different'),dict(one,rightsReference=''),dict(one,rightsReviewed=False),dict(one,id=999)):
            with self.subTest(item=item), self.assertRaises(Invalid):
                validate_decisions(document(item),self.rows)
        with self.assertRaises(Invalid):
            validate_decisions(document(one,one),self.rows)

    def test_gallery_inert_data_and_controls(self):
        rows=review_rows([candidate(1,b'a',name='</script><script>alert(1)</script>')])
        output=gallery(rows)
        self.assertNotIn('</script><script>alert(1)',output)
        self.assertIn('\\u003c/script',output)
        self.assertIn('Exportar decisiones JSON',output)
        self.assertIn('Recuperar revisión',output)
        blob=output.split('id="data">',1)[1].split('</script>',1)[0]
        self.assertEqual(json.loads(blob),rows)

    def test_bad_filename_rejected(self):
        r=candidate(1,b'a');r['filename']='../../other.png'
        with self.assertRaises(Invalid):
            review_rows([r])
