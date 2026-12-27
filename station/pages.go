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

func prepareMode(buf []byte, twoSided bool) bool { return requestMode(buf, twoSided, false) }
func requestMode(buf []byte, twoSided, inColor bool) bool {
	if !validMode(buf) {
		return false
	}
	mask := le.Uint32(buf[72:]) &^ (paperLength | paperWidth | formName)
	mask |= orientation | paperSize | copies
	if inColor {
		mask |= color
	}
	if twoSided {
		mask |= duplex
	}
	le.PutUint32(buf[72:], mask)
	le.PutUint16(buf[76:], 1) // portrait
	le.PutUint16(buf[78:], 9) // DMPAPER_A4
	le.PutUint16(buf[84:], 100)
	le.PutUint16(buf[86:], 1) // station collates copies
	le.PutUint16(buf[92:], 1) // DMCOLOR_MONOCHROME
	if inColor {
		le.PutUint16(buf[92:], 2)
	} // DMCOLOR_COLOR
	le.PutUint16(buf[94:], 1)
	if twoSided {
		le.PutUint16(buf[94:], 2)
	}
	return true
}

func acceptsMode(buf []byte, twoSided bool) bool { return checkMode(buf, twoSided, false) }
func checkMode(buf []byte, twoSided, inColor bool) bool {
	if !validMode(buf) {
		return false
	}
	mask := le.Uint32(buf[72:])
	// Drivers may return a named A4 form or an equivalent custom size.
	// A value with no corresponding dmFields bit is not a requested setting.
	dimensions := mask & (paperWidth | paperLength)
	if dimensions != 0 {
		if dimensions != paperWidth|paperLength || le.Uint16(buf[80:]) != 2970 || le.Uint16(buf[82:]) != 2100 {
			return false
		}
	} else if mask&paperSize == 0 || le.Uint16(buf[78:]) != 9 {
		return false
	}
	if mask&orientation != 0 && le.Uint16(buf[76:]) != 1 ||
		mask&copies != 0 && le.Uint16(buf[86:]) != 1 ||
		inColor && (mask&color == 0 || le.Uint16(buf[92:]) != 2) ||
		!inColor && mask&color != 0 && le.Uint16(buf[92:]) != 1 ||
		mask&scale != 0 && le.Uint16(buf[84:]) != 100 {
		return false
	}
	if twoSided {
		return mask&duplex != 0 && le.Uint16(buf[94:]) == 2
	}
	return mask&duplex == 0 || le.Uint16(buf[94:]) == 1
}

// Some class drivers omit the physical dimensions. In that case the
// validated DEVMODE and printable rectangle are the available checks.
func a4Dimensions(w, h, dx, dy float64) bool {
	if dx <= 0 || dy <= 0 {
		return false
	}
	if w <= 0 || h <= 0 {
		return true
	}
	mmW, mmH := w*25.4/dx, h*25.4/dy
	return mmW >= 208 && mmW <= 212 && mmH >= 295 && mmH <= 299
}

// A 1600-pixel scanline is DWORD-aligned for a 24-bit DIB.
func fillRGB(dst, src []byte, w, h int) {
	for y := 0; y < h; y++ {
		base := (h - 1 - y) * w * 3
		for x, g := range src[y*w : (y+1)*w] {
			i := base + 3*x
			dst[i], dst[i+1], dst[i+2] = g, g, g
		}
	}
}

// Browser pixels are top-down RGB. A positive-height 24-bit Windows DIB
// stores scan lines bottom-up and channels in blue, green, red order.
func fillColorDIB(dst, src []byte, w, h int) {
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			i, j := (y*w+x)*3, ((h-1-y)*w+x)*3
			dst[j], dst[j+1], dst[j+2] = src[i+2], src[i+1], src[i]
		}
	}
}
