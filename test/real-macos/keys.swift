// Selects an Apple input source and presses keys the way a keyboard does. Used only by run.mjs on a disposable Mac.
import Carbon
import CoreGraphics
import Foundation

func all(_ installed: Bool) -> [TISInputSource] {
  (TISCreateInputSourceList(nil, installed)?.takeRetainedValue() as? [TISInputSource]) ?? []
}
func id(_ s: TISInputSource) -> String {
  guard let p = TISGetInputSourceProperty(s, kTISPropertyInputSourceID) else { return "" }
  return Unmanaged<CFString>.fromOpaque(p).takeUnretainedValue() as String
}
func current() -> String { id(TISCopyCurrentKeyboardInputSource().takeRetainedValue()) }

let args = Array(CommandLine.arguments.dropFirst())
switch args.first ?? "" {
case "status":
  print("trusted", AXIsProcessTrusted(), "post", CGPreflightPostEventAccess(), "current", current())
  print("enabled", all(false).map(id).joined(separator: " "))
case "enable":
  for want in args.dropFirst() {
    for s in all(true) where id(s) == want { print(want, "enable ->", TISEnableInputSource(s)) }
  }
case "select":
  for s in all(false) where id(s) == args[1] { _ = TISSelectInputSource(s) }
  usleep(300_000)
  print(current())
case "press": // press <gap in ms> <virtual key code>...
  let gap = UInt32(args[1])! * 1000
  let source = CGEventSource(stateID: .hidSystemState)
  for code in args.dropFirst(2).compactMap({ CGKeyCode($0) }) {
    for down in [true, false] {
      let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)!
      e.flags = []
      e.post(tap: .cghidEventTap)
      usleep(down ? 45_000 : gap)
    }
  }
default:
  print("usage: keys status | enable <id>... | select <id> | press <gap> <code>...")
}
