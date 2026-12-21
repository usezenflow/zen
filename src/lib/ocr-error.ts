/** The OS cannot read text from the image. Kept apart from ocr.ts so screens can match it without loading the native module. */
export class OcrUnavailable extends Error {}
