# TypeScript is the only runtime in the core

Etoki's core runs only TypeScript, in the browser or Node, so it works everywhere with few dependencies to install. Python tools (ManimCE, data crunching, possibly a voice engine) are allowed only as optional generators whose output files Etoki imports. The voice engine (HeadTTS on Kokoro ONNX in the browser vs Python `kokoro`) is decided by a later spike on word-timing accuracy and licence; the Script is the same either way. The spike chose HeadTTS ([ADR 0005](0005-headtts-voice-in-the-render-browser.md)).
