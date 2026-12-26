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
func (native) Printers() ([]Printer, error) {
	enum := spool.NewProc("EnumPrintersW")
	caps := spool.NewProc("DeviceCapabilitiesW")
	var size, count uint32
	ok, _, _ := enum.Call(2, 0, 2, 0, 0, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)))
	if ok != 0 && size == 0 {
		return nil, nil
	}
	if size == 0 || size > 32<<20 {
		return nil, failed
	}
	b := make([]byte, size)
	ok, _, _ = enum.Call(2, 0, 2, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)), uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)))
	if ok == 0 || uintptr(count)*unsafe.Sizeof(printerInfo{}) > uintptr(len(b)) {
		return nil, failed
	}
	var list []Printer
	for _, v := range unsafe.Slice((*printerInfo)(unsafe.Pointer(&b[0])), count) {
		name, driver, port := readName(b, v.name), readName(b, v.driver), readName(b, v.port)
		if name == "" {
			continue
		}
		state := statusCode(name, driver, port, v.attrs, v.status, v.jobs)
		two := false
		if state == "ready" {
			value, _, _ := caps.Call(uintptr(unsafe.Pointer(v.name)), uintptr(unsafe.Pointer(v.port)), 7, 0, 0)
			two = int32(value) == 1
		}
		list = append(list, Printer{displayID(name, driver, port), name, driver, state, two})
	}
	runtime.KeepAlive(b)
	return list, nil
}
func (native) ConfirmRelease(d Printer, p Plan, id string) bool {
	sides := "One side"
	if p.Duplex {
		sides = "Both sides"
	}
	msg := fmt.Sprintf("Allow the customer to start one physical print job?\nకస్టమర్ ప్రింట్ ప్రారంభించడానికి అనుమతించాలా?\n\n%s   |   %s\nA4, black and white, %s\nPages: %d   Copies: %d   Sheets: %d\n\nFor up to 2 minutes, this customer can start printing without another confirmation. Stay at the PC. No payment is collected.\nరెండు నిమిషాల లోపు కస్టమర్ నొక్కితే మళ్లీ అడగకుండా ప్రింట్ వస్తుంది. చెల్లింపు లేదు.", id, d.Name, sides, p.Pages, p.Copies, p.sheets())
	result, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(msg))), uintptr(unsafe.Pointer(wide("PayNPrint | Allow one customer release"))), 0x50134)
	return result == 6
}
func (native) Confirm(d Printer, p Plan) bool {
	sides := "One side"
	if p.Duplex {
		sides = "Both sides, long edge"
	}
	msg := fmt.Sprintf("Print on paper now?\nఇప్పుడు ప్రింట్ చేయాలా?\n\n%s\nA4, black and white, %s\nPages / పేజీలు   %d\nCopies / కాపీలు   %d\nSheets / షీట్లు   %d\n\nYes will send this job to the printer. No payment will be collected.\nప్రింట్ కోసం Yes నొక్కండి. చెల్లింపు లేదు.", d.Name, sides, p.Pages, p.Copies, p.sheets())
	result, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(msg))), uintptr(unsafe.Pointer(wide("PayNPrint | Confirm physical print"))), 0x50134)
	return result == 6
}
func printerDC(name *uint16, two bool) uintptr {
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
	if int32(result) != 1 || !prepareMode(in, two) {
		return 0
	}
	result, _, _ = props.Call(0, h, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&out[0])), uintptr(unsafe.Pointer(&in[0])), 10)
	if int32(result) != 1 || !acceptsMode(out, two) {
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
type grayBitmap struct {
	size                                            uint32
	w, h                                            int32
	planes, bits                                    uint16
	compression, bytes, xppm, yppm, used, important uint32
	palette                                         [256]uint32
}

func (native) Print(d Printer, p Plan, data []byte) (int, error) {
	if !p.valid() || len(data) != p.Pages*pageBytes {
		return 0, failed
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	dc := printerDC(wide(d.Name), p.Duplex)
	if dc == 0 {
		return 0, failed
	}
	defer gdi.NewProc("DeleteDC").Call(dc)
	cap := func(i uintptr) float64 { v, _, _ := gdi.NewProc("GetDeviceCaps").Call(dc, i); return float64(int32(v)) }
	pw, ph, dx, dy := cap(8), cap(10), cap(88), cap(90)
	if pw < 1 || ph < 1 || dx < 1 || dy < 1 || pw/dx >= ph/dy {
		return 0, failed
	}
	ratio := math.Min(pw/dx/width, ph/dy/height)
	w, h := uintptr(width*ratio*dx), uintptr(height*ratio*dy)
	x, y := (uintptr(pw)-w)/2, (uintptr(ph)-h)/2
	info := grayBitmap{size: 40, w: width, h: -height, planes: 1, bits: 8, bytes: pageBytes, used: 256}
	for i := range info.palette {
		info.palette[i] = uint32(i) * 0x10101
	}
	doc := docInfo{size: int32(unsafe.Sizeof(docInfo{})), name: wide("PayNPrint - Local A4 job")}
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
			gdi.NewProc("SetStretchBltMode").Call(dc, 4)
			gdi.NewProc("SetBrushOrgEx").Call(dc, 0, 0, 0)
			n, _, _ := gdi.NewProc("StretchDIBits").Call(dc, x, y, w, h, 0, 0, width, height, uintptr(unsafe.Pointer(&data[i*pageBytes])), uintptr(unsafe.Pointer(&info)), 0, 0x00CC0020)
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
