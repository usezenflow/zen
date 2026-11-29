# Capture

[← Architecture](README.md)

Every way a thought gets into zen ends the same way: as text handed to `think()`. Voice goes through the OS recognizer, photos through on-device OCR, PDFs through their text layer, and shares through the share sheet.

![Capture in code](code-capture.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [hold.tsx:26](../../src/components/hold.tsx#L26) `Hold` | press, hold and release, and the wave that follows your voice |
| 2 | [ears.ts:50](../../src/lib/ears.ts#L50) `listenLive` | starts `expo-speech-recognition` in `vi-VN`, streams interim words, stops on release |
| 3 | [share.ts:10](../../src/lib/share.ts#L10) `sharedOf` | what came in from another app, and which capture path reads it |
| 4 | [capture.tsx:126](../../src/components/capture.tsx#L126) `PhotoView`, [capture.tsx:106](../../src/components/capture.tsx#L106) `PdfView` | `expo-text-extractor` for photos, `expo-pdf-text-extract` for PDFs |
| 5 | [ears.ts:31](../../src/lib/ears.ts#L31) `transcripts` | up to five hypotheses go to the reader, which keeps the best |
| 6 | [capture.tsx:43](../../src/components/capture.tsx#L43) `TypeBar` | typing, with hints for typos and guessed hours |
| 7 | [index.tsx:560](../../src/app/index.tsx#L560) | `think(text, …)`: from here on it is [nlu.md](nlu.md) |

**Why `micReset` matters** ([ears.ts:15](../../src/lib/ears.ts#L15)): every exit (stop, early release, error, app to background, a reload) aborts and frees the audio session, so the iOS mic dot always clears.
