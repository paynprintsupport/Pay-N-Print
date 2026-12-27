package main

import (
	"errors"
	"fmt"
	"math"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

type native struct{}

func systemDLL(file string) *syscall.LazyDLL {
	var path [512]uint16
	n, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("GetSystemDirectoryW").Call(uintptr(unsafe.Pointer(&path[0])), uintptr(len(path)))
	if n == 0 || n >= uintptr(len(path)) {
		panic("Cannot locate the Windows system directory")
	}
	return syscall.NewLazyDLL(filepath.Join(syscall.UTF16ToString(path[:n]), file))
}

var (
	spool  = systemDLL("winspool.drv")
	gdi    = systemDLL("gdi32.dll")
	shell  = systemDLL("shell32.dll")
	user   = systemDLL("user32.dll")
	failed = errors.New("review printer and Windows queue")
)

func wide(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func openBrowser(url string) {
	shell.NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(wide("open"))), uintptr(unsafe.Pointer(wide(url))), 0, 0, 1)
}

// Layout of PRINTER_INFO_2W. The strings live inside the enumerated buffer.
type printerInfo struct {
	server, name, share, port, driver, comment, location, mode, sep, processor, datatype, params, security *uint16
	attrs, priority, defaultPriority, start, until, status, jobs, ppm                                      uint32
}

func readName(b []byte, p *uint16) string {
	offset := uintptr(unsafe.Pointer(p)) - uintptr(unsafe.Pointer(&b[0]))
	if p == nil || offset >= uintptr(len(b)) || offset%2 != 0 {
		return ""
	}
	return syscall.UTF16ToString(unsafe.Slice(p, (uintptr(len(b))-offset)/2))
}

const (
	enumLocal       = 0x2
	enumConnections = 0x4
)

func (native) Printers() ([]Printer, error) {
	list, err := enumerate(enumLocal | enumConnections)
	if err != nil {
		// A disconnected share should not hide USB and local TCP/IP queues.
		return enumerate(enumLocal)
	}
	return list, nil
}

func enumerate(flags uintptr) ([]Printer, error) {
	enum := spool.NewProc("EnumPrintersW")
	caps := spool.NewProc("DeviceCapabilitiesW")
	var size, count uint32
	ok, _, _ := enum.Call(flags, 0, 2, 0, 0, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)))
	if ok != 0 && size == 0 {
		return nil, nil
	}
	if size == 0 || size > 32<<20 {
		return nil, failed
	}
	b := make([]byte, size)
	ok, _, _ = enum.Call(flags, 0, 2, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)), uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)))
	if ok == 0 || uintptr(count)*unsafe.Sizeof(printerInfo{}) > uintptr(len(b)) {
		return nil, failed
	}
	var list []Printer
	seen := make(map[string]bool)
	for _, v := range unsafe.Slice((*printerInfo)(unsafe.Pointer(&b[0])), count) {
		name, driver, port := readName(b, v.name), readName(b, v.driver), readName(b, v.port)
		if name == "" || seen[name] {
			continue
		}
		seen[name] = true
		state := statusCode(name, driver, port, v.attrs, v.status, v.jobs)
		two, inColor := false, false
		if state == "ready" {
			value, _, _ := caps.Call(uintptr(unsafe.Pointer(v.name)), uintptr(unsafe.Pointer(v.port)), 7, 0, 0)
			two = int32(value) == 1
			const dcColorDevice = 32
			value, _, _ = caps.Call(uintptr(unsafe.Pointer(v.name)), uintptr(unsafe.Pointer(v.port)), dcColorDevice, 0, 0)
			inColor = int32(value) == 1
		}
		list = append(list, Printer{displayID(name, driver, port), name, driver, state, two, inColor})
	}
	runtime.KeepAlive(b)
	return list, nil
}
func (native) ConfirmRelease(d Printer, p Plan, id string) bool {
	sides := "One side"
	if p.Duplex {
		sides = "Both sides"
	}
	msg := fmt.Sprintf("Allow the customer to start one physical print job?\nకస్టమర్ ప్రింట్ ప్రారంభించడానికి అనుమతించాలా?\n\n%s   |   %s\nA4, %s, %s\nPages: %d   Copies: %d   Sheets: %d\n\nFor up to 2 minutes, this customer can start printing without another confirmation. Stay at the PC. No payment is collected.\nరెండు నిమిషాల లోపు కస్టమర్ నొక్కితే మళ్లీ అడగకుండా ప్రింట్ వస్తుంది. చెల్లింపు లేదు.", id, d.Name, p.inkName(), sides, p.Pages, p.Copies, p.sheets())
	result, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(msg))), uintptr(unsafe.Pointer(wide("PayNPrint | Allow one customer release"))), 0x50134)
	return result == 6
}
func (native) Confirm(d Printer, p Plan) bool {
	sides := "One side"
	if p.Duplex {
		sides = "Both sides, long edge"
	}
	msg := fmt.Sprintf("Print on paper now?\nఇప్పుడు ప్రింట్ చేయాలా?\n\n%s\nA4, %s, %s\nPages / పేజీలు   %d\nCopies / కాపీలు   %d\nSheets / షీట్లు   %d\n\nYes will send this job to the printer. No payment will be collected.\nప్రింట్ కోసం Yes నొక్కండి. చెల్లింపు లేదు.", d.Name, p.inkName(), sides, p.Pages, p.Copies, p.sheets())
	result, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(msg))), uintptr(unsafe.Pointer(wide("PayNPrint | Confirm physical print"))), 0x50134)
	return result == 6
}
func printerDC(name *uint16, two, inColor bool) uintptr {
	var h uintptr
	ok, _, _ := spool.NewProc("OpenPrinterW").Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&h)), 0)
	if ok == 0 {
		return 0
	}
	defer spool.NewProc("ClosePrinter").Call(h)
	props := spool.NewProc("DocumentPropertiesW")
	size, _, _ := props.Call(0, h, uintptr(unsafe.Pointer(name)), 0, 0, 0)
	if int32(size) < 100 || size > 1024*1024 {
		return 0
	}
	in, out := make([]byte, size), make([]byte, size)
	result, _, _ := props.Call(0, h, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&in[0])), 0, 2)
	if int32(result) != 1 || !requestMode(in, two, inColor) {
		return 0
	}
	result, _, _ = props.Call(0, h, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&out[0])), uintptr(unsafe.Pointer(&in[0])), 10)
	if int32(result) != 1 || !checkMode(out, two, inColor) {
		return 0
	}
	dc, _, _ := gdi.NewProc("CreateDCW").Call(uintptr(unsafe.Pointer(wide("WINSPOOL"))), uintptr(unsafe.Pointer(name)), 0, uintptr(unsafe.Pointer(&out[0])))
	return dc
}

type docInfo struct {
	size                   int32
	name, output, datatype *uint16
	flags                  uint32
}
type rgbBitmap struct {
	size                                            uint32
	w, h                                            int32
	planes, bits                                    uint16
	compression, bytes, xppm, yppm, used, important uint32
}

// Creating a private DC tests the driver settings without changing Windows
// defaults or sending any document to the spooler.
func (native) CanRender(d Printer, p Plan) bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	dc := printerDC(wide(d.Name), p.Duplex, p.Color)
	if dc == 0 {
		return false
	}
	defer gdi.NewProc("DeleteDC").Call(dc)
	_, _, _, _, ok := imageArea(dc)
	return ok
}

func imageArea(dc uintptr) (x, y, w, h uintptr, ok bool) {
	cap := func(i uintptr) float64 { v, _, _ := gdi.NewProc("GetDeviceCaps").Call(dc, i); return float64(int32(v)) }
	pw, ph, dx, dy := cap(8), cap(10), cap(88), cap(90)
	if pw < 1 || ph < 1 || dx < 1 || dy < 1 || pw/dx >= ph/dy {
		return
	}
	// Some drivers accept an A4 DEVMODE but silently revert to a different
	// form. Verify physical size when the driver reports it.
	if !a4Dimensions(cap(110), cap(111), dx, dy) {
		return
	}
	ratio := math.Min(pw/dx/width, ph/dy/height)
	w, h = uintptr(math.Min(pw, width*ratio*dx)), uintptr(math.Min(ph, height*ratio*dy))
	return (uintptr(pw) - w) / 2, (uintptr(ph) - h) / 2, w, h, w > 0 && h > 0
}

func (native) Print(d Printer, p Plan, data []byte, title string) (int, error) {
	if !p.valid() || (p.Color && !d.Color) || len(data) != p.byteCount() {
		return 0, failed
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	dc := printerDC(wide(d.Name), p.Duplex, p.Color)
	if dc == 0 {
		return 0, failed
	}
	defer gdi.NewProc("DeleteDC").Call(dc)
	x, y, w, h, fits := imageArea(dc)
	if !fits {
		return 0, failed
	}
	// A conventional 24-bit bottom-up bitmap also works with drivers that
	// cannot scale indexed, top-down grayscale bitmaps.
	info := rgbBitmap{size: 40, w: width, h: height, planes: 1, bits: 24, bytes: 3 * pageBytes}
	rgb := make([]byte, 3*pageBytes)
	defer clear(rgb)
	doc := docInfo{size: int32(unsafe.Sizeof(docInfo{})), name: wide(title)}
	job, _, _ := gdi.NewProc("StartDocW").Call(dc, uintptr(unsafe.Pointer(&doc)))
	if int32(job) <= 0 {
		return 0, failed
	}
	done := false
	defer func() {
		if !done {
			gdi.NewProc("AbortDoc").Call(dc)
		}
	}()
	for _, i := range p.sequence() {
		ok, _, _ := gdi.NewProc("StartPage").Call(dc)
		if int32(ok) <= 0 {
			return 0, failed
		}
		if i >= 0 {
			page := data[i*p.stride() : (i+1)*p.stride()]
			if p.Color {
				fillColorDIB(rgb, page, width, height)
			} else {
				fillRGB(rgb, page, width, height)
			}
			gdi.NewProc("SetStretchBltMode").Call(dc, 4)
			gdi.NewProc("SetBrushOrgEx").Call(dc, 0, 0, 0)
			n, _, _ := gdi.NewProc("StretchDIBits").Call(dc, x, y, w, h, 0, 0, width, height, uintptr(unsafe.Pointer(&rgb[0])), uintptr(unsafe.Pointer(&info)), 0, 0x00CC0020)
			if int32(n) <= 0 {
				return 0, failed
			}
		}
		ok, _, _ = gdi.NewProc("EndPage").Call(dc)
		if int32(ok) <= 0 {
			return 0, failed
		}
	}
	ok, _, _ := gdi.NewProc("EndDoc").Call(dc)
	if int32(ok) <= 0 {
		return 0, failed
	}
	done = true
	return int(job), nil
}
