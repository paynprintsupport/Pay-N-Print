package main

import (
	"slices"
	"testing"
)

func TestInstalledPrinterSelection(t *testing.T) {
	for _, v := range []struct {
		name, driver, port string
		flags, status      uint32
		want               string
	}{
		{"Front counter", "HP Universal Printing PCL 6", "IP_192.0.2.10", 0, 0, "ready"},
		{"Photo", "EPSON L-series", "USB002", 0, 0, "ready"},
		{"Canon inkjet", "Canon IJ XPS Driver", "WSD-123", 0, 0, "ready"},
		{"Office", "Brother BR-Script3", "BRN-01", 0, 0, "ready"},
		{"Network", "Microsoft IPP Class Driver", "WSD-abc", 0, 0x01000000, "ready"},
		{"Shared copier", "Xerox Global Print Driver PS", "Ne02:", 0x10, 0, "ready"},
		{"Store", "RICOH PCL6", "LPT1:", 0, 0x00020000, "ready"},
		{"షాపు", "Generic PCL", "USB001", 0, 0, "ready"},
		{"Back office", "Unknown Manufacturer", "PORTPROMPT:", 0, 0, "virtual"},
		{"Printer", "Class Driver", "USB001, FILE:", 0, 0, "virtual"},
		{"Print", "Microsoft XPS Document Writer v4", "XPSPort:", 0, 0, "virtual"},
		{"Print", "Shared", "SHRFAX:", 0, 0, "virtual"},
		{"Print", "Shared", "USB003", 0x4000, 0, "virtual"},
		{"Print", "Generic / Text Only", "LPT1:", 0, 0, "settings"},
		{"Print", "", "USB001", 0, 0, "driverMissing"},
		{"Printer", "HP Laser", "USB001", 0, 0x01000080, "offline"},
		{"MFP", "Epson", "WSD-02", 0, 0x020008, "paper"},
	} {
		if got := statusCode(v.name, v.driver, v.port, v.flags, v.status, 0); got != v.want {
			t.Errorf("%s = %s, want %s", v.driver, got, v.want)
		}
	}
}

type driverCheck struct {
	*fakeDevice
	ok bool
}

func (d *driverCheck) CanRender(_ Printer, _ Plan) bool { return d.ok }
func TestDriverRecheckWithoutSpooling(t *testing.T) {
	f := setup()
	device := &driverCheck{f.device, false}
	f.OS = device
	if got := f.request(t, "check", ""); got.Ticket != "" || got.Status != "settings" {
		t.Fatal(got)
	}
	device.ok = true
	r := f.request(t, "check", "")
	if r.Ticket == "" {
		t.Fatal("no ticket for compatible device")
	}
	device.ok = false
	if got := f.request(t, "print", r.Ticket); got.Error != "settings" || device.sent != 0 || device.prompts != 0 {
		t.Fatal(got)
	}
}
func TestMultiVendorSpooler(t *testing.T) {
	for _, driver := range []string{"HP PCL", "Canon UFR II", "Epson ESC/P-R", "Brother", "Microsoft IPP Class Driver", "Universal PS"} {
		f := setup()
		f.device.printer = Printer{ID: displayID("Counter", driver, "WSD-1"), Name: "Counter", Driver: driver, Status: "ready", Duplex: false}
		f.p.ID = f.device.printer.ID
		f.p.Duplex = true
		if got := f.request(t, "check", ""); got.Status != "simplex" || got.Ticket != "" {
			t.Fatal(driver, got)
		}
		f.p.Duplex = false
		r := f.request(t, "check", "")
		if r.Ticket == "" || f.request(t, "print", r.Ticket).Status != "submitted" || f.device.sent != 1 || f.device.prompts != 1 {
			t.Fatal(driver)
		}
	}
}
func TestBitmapAndMedia(t *testing.T) {
	if !a4Dimensions(2480, 3508, 300, 300) || !a4Dimensions(4960, 3508, 600, 300) || a4Dimensions(2550, 3300, 300, 300) || a4Dimensions(50, 300, 203, 203) {
		t.Fatal("paper detection")
	}
	pixels := make([]byte, 24)
	fillRGB(pixels, []byte{1, 2, 3, 4, 5, 6, 7, 8}, 4, 2)
	if !slices.Equal(pixels, []byte{5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4}) {
		t.Fatal("bitmap orientation or color")
	}
	b := make([]byte, 220)
	le.PutUint16(b[68:], 220)
	le.PutUint32(b[72:], paperLength|paperWidth)
	le.PutUint16(b[80:], 2970)
	le.PutUint16(b[82:], 2100)
	if !acceptsMode(b, false) || acceptsMode(b, true) {
		t.Fatal("custom A4")
	}
	le.PutUint16(b[82:], 2180)
	if acceptsMode(b, false) {
		t.Fatal("overridden paper")
	}
	le.PutUint32(b[72:], paperSize|color)
	le.PutUint16(b[78:], 9)
	le.PutUint16(b[92:], 2)
	if acceptsMode(b, false) {
		t.Fatal("color override")
	}
}
