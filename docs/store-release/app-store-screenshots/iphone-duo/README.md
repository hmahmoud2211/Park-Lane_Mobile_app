# iPhone Duo: no screenshots yet (blocked)

No iPhone Duo screenshots were made, on purpose. Screenshots from another device were not resized to fit.

- Apple's sizes: outer display 1398 × 2034, inner display 2007 × 2853 (portrait). Required only from
  **April 2027**, for apps built with the iOS 27.1 SDK or later. Not needed for version 1.0.0.
- Xcode 27.2 on this Mac knows the "iPhone Duo" simulator type (needs iOS 27.1 or later), and the iOS 27.2
  simulator runtime was installed on 29 Nov 2026. But that runtime does not list iPhone Duo as a supported device,
  so `xcrun simctl create` answers "Incompatible device". A later Xcode or runtime update should add it.

When it works: create the simulator, then run `automation/capture-screenshots.sh iphone-duo <UDID>` and
`automation/validate-screenshots.py`. Check both the folded (outer) and unfolded (inner) display.
