import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from import_api_profiles import build, parse_profile, measurement

def profile(ident=6529):
    return {"get":"players/profiles","parameters":{"player":str(ident)},"errors":[],
            "results":1,"paging":{"current":1,"total":1},"response":[{"player":{
                "id":ident,"name":"F. Zampedri","firstname":"Fernando Matías","lastname":"Zampedri",
                "birth":{"date":"1988-02-14","place":"Chajarí","country":"Argentina"},
                "nationality":"Argentina","height":"184 cm","weight":"84","photo":"https://example.com/photo",
                "age":38,"number":9,"position":"Attacker"}}]}

class TestApiProfiles(unittest.TestCase):
    def test_export_only_reference_fields(self):
        r=parse_profile("6529.json",json.dumps(profile()),"2026-12-29")
        self.assertEqual(r["heightCm"],184)
        self.assertEqual(r["weightKg"],84)
        self.assertEqual(r["link"]["localId"],"zampedri")
        self.assertNotIn("photo",r)
        self.assertNotIn("number",r)
        self.assertNotIn("age",r)

    def test_id_or_api_error_rejected(self):
        with self.assertRaises(ValueError):
            parse_profile("201905.json",json.dumps(profile()),"2026-12-29")
        p=profile();p["errors"]={"plan":"blocked"}
        with self.assertRaises(ValueError):
            parse_profile("6529.json",json.dumps(p),"2026-12-29")

    def test_incomplete_name_does_not_link(self):
        p=profile();p["response"][0]["player"]["firstname"]=None
        r=parse_profile("6529.json",json.dumps(p),"2026-12-29")
        self.assertIsNone(r["link"])

    def test_nulls_units_and_invalid_birth(self):
        self.assertIsNone(measurement(None,"cm",100,230))
        with self.assertRaises(ValueError): measurement("184 kg","cm",100,230)
        p=profile();p["response"][0]["player"]["birth"]["date"]="2027-01-01"
        with self.assertRaises(ValueError): parse_profile("6529.json",json.dumps(p),"2026-12-29")

    def test_ambiguous_two_ids_rejected(self):
        a,b=profile(201905),profile(309608)
        a["response"][0]["player"].update(firstname="Vicente",lastname="Bernedo García Huidobro")
        b["response"][0]["player"].update(firstname="Vicente",lastname="Bernedo")
        a["response"][0]["player"]["birth"]["date"]="2001-01-22"
        b["response"][0]["player"]["birth"]["date"]="2001-01-23"
        with self.assertRaisesRegex(ValueError,"Ambiguous"):
            build({"201905.json":json.dumps(a).encode(),"309608.json":json.dumps(b).encode()},"2026-12-29")
