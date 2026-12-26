package main

import (
	"runtime"
	"syscall"
	"unsafe"
)

// JOB_INFO_1W from Winspool.h. All pointer data stays within the call.
type jobInfo1 struct {
	id                                                     uint32
	printer, machine, user, document, datatype, statusText *uint16
	flags, priority, position, totalPages, pagesPrinted    uint32
	submitted                                              [8]uint16
}

func (native) JobState(name string, id int, title string) string {
	if name == "" || id <= 0 || title == "" {
		return "unknown"
	}
	var handle uintptr
	ok, _, _ := spool.NewProc("OpenPrinterW").Call(uintptr(unsafe.Pointer(wide(name))), uintptr(unsafe.Pointer(&handle)), 0)
	if ok == 0 {
		return "unknown"
	}
	defer spool.NewProc("ClosePrinter").Call(handle)
	get := spool.NewProc("GetJobW")
	var size uint32
	_, _, err := get.Call(handle, uintptr(id), 1, 0, 0, uintptr(unsafe.Pointer(&size)))
	if err != syscall.ERROR_INSUFFICIENT_BUFFER || uintptr(size) < unsafe.Sizeof(jobInfo1{}) || size > 1<<20 {
		return "unknown"
	}
	b := make([]byte, size)
	defer clear(b)
	ok, _, _ = get.Call(handle, uintptr(id), 1, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)), uintptr(unsafe.Pointer(&size)))
	if ok == 0 || uintptr(size) < unsafe.Sizeof(jobInfo1{}) || int(size) > len(b) {
		return "unknown"
	}
	info := (*jobInfo1)(unsafe.Pointer(&b[0]))
	if int(info.id) != id || readName(b[:size], info.document) != title {
		return "unknown"
	}
	state := jobStatus(info.flags, info.statusText != nil)
	runtime.KeepAlive(b)
	return state
}
