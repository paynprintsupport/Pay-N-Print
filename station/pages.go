package main

import "encoding/binary"

// Each copy must start on a fresh front. -1 represents a blank back.
func (p Plan) sequence() []int {
	var order []int
	for c := 0; c < p.Copies; c++ {
		if c > 0 && p.Duplex && p.Pages%2 != 0 {
			order = append(order, -1)
		}
		for i := 0; i < p.Pages; i++ {
			order = append(order, i)
		}
	}
	return order
}

// DEVMODEW, public prefix only. Preserve any driver-specific trailing bytes.
const (
	orientation = 1
	paperSize   = 2
	paperLength = 4
	paperWidth  = 8
	scale       = 16
	copies      = 0x100
	color       = 0x800
	duplex      = 0x1000
	formName    = 0x10000
)

var le = binary.LittleEndian

func validMode(buf []byte) bool {
	if len(buf) < 100 {
		return false
	}
	n := int(le.Uint16(buf[68:]))
	return n >= 100 && n+int(le.Uint16(buf[70:])) <= len(buf)
}

func prepareMode(buf []byte, twoSided bool) bool {
	if !validMode(buf) {
		return false
	}
	mask := le.Uint32(buf[72:]) &^ (paperLength | paperWidth | formName)
	mask |= orientation | paperSize | copies
	if twoSided {
		mask |= duplex
	}
	le.PutUint32(buf[72:], mask)
	le.PutUint16(buf[76:], 1) // portrait
	le.PutUint16(buf[78:], 9) // DMPAPER_A4
	le.PutUint16(buf[84:], 100)
	le.PutUint16(buf[86:], 1) // station collates copies
	le.PutUint16(buf[92:], 1) // grayscale
	le.PutUint16(buf[94:], 1)
	if twoSided {
		le.PutUint16(buf[94:], 2)
	}
	return true
}

func acceptsMode(buf []byte, twoSided bool) bool {
	if !validMode(buf) {
		return false
	}
	mask := le.Uint32(buf[72:])
	if mask&paperSize == 0 || le.Uint16(buf[78:]) != 9 || le.Uint16(buf[76:]) != 1 ||
		le.Uint16(buf[86:]) != 1 || mask&scale != 0 && le.Uint16(buf[84:]) != 100 {
		return false
	}
	if twoSided {
		return mask&duplex != 0 && le.Uint16(buf[94:]) == 2
	}
	return mask&duplex == 0 || le.Uint16(buf[94:]) == 1
}
