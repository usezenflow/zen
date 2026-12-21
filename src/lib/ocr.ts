import { extractTextFromImage, isSupported } from "expo-text-extractor";
import { OcrUnavailable } from "./ocr-error";

export { OcrUnavailable };

/**
 * Text lines of an image, top to bottom (Apple Vision on iOS, ML Kit on Android). Lines only, no
 * boxes: chunking reads the timestamp lines instead. Throws `OcrUnavailable` where the OS cannot read.
 */
export async function ocr(uri: string): Promise<string[]> {
	if (!isSupported) throw new OcrUnavailable();
	try {
		return await extractTextFromImage(uri);
	} catch {
		throw new OcrUnavailable();
	}
}
