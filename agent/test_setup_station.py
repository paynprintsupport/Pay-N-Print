import tempfile
import unittest
import json
from pathlib import Path
from setup_station import read_pairing,choose_number,locate_exe,ORIGIN
class SetupTest(unittest.TestCase):
    def test_pairing_accepts_only_expected_project(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"station.json";base={"origin":ORIGIN,"kioskId":"cc25cc53-d89d-4c4c-8946-b66496254036","machineSecret":"A"*43}
            p.write_text(json.dumps({**base,"printer":"untrusted"}))
            self.assertEqual(read_pairing(p),base)
            p.write_text(json.dumps({**base,"agentEndpoint":"https://example.com"}))
            with self.assertRaises(ValueError):read_pairing(p)
            p.write_text(json.dumps({**base,"origin":"https://example.com"}))
            with self.assertRaises(ValueError):read_pairing(p)
    def test_printer_selection(self):
        self.assertEqual(choose_number(["Canon","HP"],lambda _: "2"),"HP")
        with self.assertRaises(ValueError):choose_number([])
    def test_executable_detection(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"SumatraPDF"/"SumatraPDF.exe";p.parent.mkdir();p.touch()
            self.assertEqual(locate_exe("SumatraPDF/SumatraPDF.exe",["",d]),str(p))
if __name__=="__main__":unittest.main()
