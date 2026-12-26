//go:build !windows

package main

import "errors"

type native struct{}

func (native) Printers() ([]Printer, error)                     { return nil, nil }
func (native) Confirm(Printer, Plan) bool                       { return false }
func (native) Print(Printer, Plan, []byte, string) (int, error) { return 0, errors.New("Windows only") }
func openBrowser(string)                                        {}
