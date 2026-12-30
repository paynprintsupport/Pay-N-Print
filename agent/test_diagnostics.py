import json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import station
from preflight import run_converter_checks,make_print_sample,verified_a4
import diagnostics
class DiagnosticsTest(unittest.TestCase):
    def setUp(self):
        self.config={"origin":station.ORIGIN,"agentEndpoint":station.AGENT_ENDPOINT,"kioskId":"cc25cc53-d89d-4c4c-8946-b66496254036","machineSecret":"A"*43,"printer":"Canon","sumatra":__file__}
    def test_paired_probe_only_fixed_origin(self):
        with patch("station.post_json",return_value={"paired":True,"pilot":True}) as post:
            self.assertTrue(station.send(self.config,"probe")["paired"])
            post.assert_called_once_with(station.AGENT_ENDPOINT+"?op=probe",{"kioskId":self.config["kioskId"],"machineSecret":self.config["machineSecret"]})
            for c in ({**self.config,"origin":"https://example.com"},{**self.config,"agentEndpoint":"https://example.com"},{**self.config,"machineSecret":"bad"}):
                with self.assertRaises(RuntimeError):station.send(c,"probe")
            with self.assertRaises(RuntimeError):station.send(self.config,"checkout")
            with self.assertRaises(RuntimeError):station.send(self.config,"probe",machineSecret="x")
            self.assertEqual(post.call_count,1)
    def test_remote_station_exact_domain(self):
        with patch("station.post_json",return_value={"paired":True}) as post:
            for origin in station.ORIGINS:
                config={**self.config,"origin":origin,"agentEndpoint":origin+"/api/jobs"}
                station.send(config,"probe")
                self.assertEqual(post.call_args.args[0],origin+"/api/jobs?op=probe")
            with self.assertRaises(RuntimeError):station.send({**self.config,"agentEndpoint":"https://atm-test.paynprint.shop/api/jobs"},"probe")
    def test_generated_a4_samples(self):
        self.assertEqual(run_converter_checks({},include_office=False),{"PDF":True,"PNG":True,"JPG":True})
        self.assertFalse(run_converter_checks({},include_office=True)["Office RTF"])
    def test_exactly_one_sheet_and_review_if_unconfirmed(self):
        with tempfile.TemporaryDirectory() as d,patch("station.printer_ready",return_value=True),patch("station.LEDGER",Path(d)/"ledger"):
            marker=Path(d)/"review.json";calls=[]
            def printer(c,f,p):
                calls.append(f);self.assertTrue(verified_a4(p));self.assertTrue(marker.exists());raise RuntimeError("uncertain")
            self.assertFalse(diagnostics.optional_print(self.config,lambda _: "no",printer,marker));self.assertEqual(calls,[])
            self.assertFalse(diagnostics.optional_print(self.config,lambda _: "PRINT",printer,marker));self.assertTrue(marker.exists())
            self.assertEqual(calls,[{"mode":"bw","copies":1,"pages":1}])
            self.assertFalse(diagnostics.optional_print(self.config,lambda _: "PRINT",printer,marker));self.assertEqual(len(calls),1)
    def test_completed_local_sample_clears_marker(self):
        with tempfile.TemporaryDirectory() as d,patch("station.printer_ready",return_value=True),patch("station.LEDGER",Path(d)/"ledger"):
            marker=Path(d)/"review.json"
            self.assertTrue(diagnostics.optional_print(self.config,lambda _: "PRINT",lambda c,f,p:self.assertTrue(verified_a4(p)),marker));self.assertFalse(marker.exists())
if __name__=="__main__":unittest.main()
