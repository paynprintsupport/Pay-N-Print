import tempfile
import unittest
from pathlib import Path
from onefile import location, self_test

class OnefileTest(unittest.TestCase):
    def test_default_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            folder=root/"Download";folder.mkdir()
            self.assertEqual(location(folder/"Agent.exe",root/"local"),root/"local"/"PayNPrint"/"ATM-SelfHost")
    def test_existing_ledger_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);folder=root/"Existing";folder.mkdir()
            (folder/"station-ledger.json").write_text("{}")
            self.assertEqual(location(folder/"Agent.exe",root/"local"),folder.resolve())
    def test_converter(self):
        self.assertEqual(self_test(),0)

if __name__=="__main__":unittest.main()
