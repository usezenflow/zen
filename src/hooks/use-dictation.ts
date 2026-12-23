import { addDays } from "date-fns";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { type RefObject, useEffect, useRef, useState } from "react";
import { type SharedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { releaseStops } from "@/lib/capture/dictation";
import { getCachedWindowSessions } from "@/lib/session-cache";
import { speechHints } from "@/lib/speech";
import { useSpeechLang } from "@/lib/speech-lang";

/** Dictation appends to the text that was there when the mic started. */
const joinText = (base: string, said: string) => (base.trim() ? `${base.trimEnd()} ${said}` : said);

/** The mic that started the session: speech events reach every mounted mic, and only this one may act on them. */
let speaker: object | null = null;

/** What the dictation hook needs from its screen: the draft, the flags it sets, and what a finished session does. */
export interface DictationOptions {
	draftRef: RefObject<string>;
	setDraft: (text: string) => void;
	setTyping: (typing: boolean) => void;
	setDenied: (denied: boolean) => void;
	setFailed: (failed: boolean) => void;
	tz: string;
	/** A session that heard words ended: the text goes to the reader. */
	onSpoken: (text: string) => void;
	/** The recogniser gave up on the audio. */
	onNoMatch: () => void;
}

/** What the capture screen reads from `useDictation`. */
export interface Dictation {
	listening: boolean;
	/** The microphone level, for the wave. */
	level: SharedValue<number>;
	startListening: () => Promise<void>;
	micHold: () => void;
	micRelease: () => void;
	/** Ends listening now; the session's end still sends the words heard. */
	stop: () => void;
}

/** Tap or hold to speak: OS dictation writes live text into the draft and reports when the session ends. */
export function useDictation(options: DictationOptions): Dictation {
	const [listening, setListening] = useState(false);
	// Words the recogniser has not finished yet: drawn faded, the rest is solid.
	const committedRef = useRef("");
	// Speech state read by the native listeners, which are set once per mount.
	const listeningRef = useRef(false);
	const pendingStop = useRef(false);
	const holding = useRef(false);
	const pressedAt = useRef(0);
	const spokenRef = useRef(false);
	const baseRef = useRef("");
	const speechLang = useSpeechLang();

	const onResult = (transcript: string, isFinal: boolean) => {
		if (!transcript) return;
		spokenRef.current = true;
		if (isFinal) {
			committedRef.current = joinText(committedRef.current, transcript);
		}
		options.setDraft(joinText(baseRef.current, isFinal ? committedRef.current : joinText(committedRef.current, transcript)));
	};
	// Every way a session can stop lands here, so the screen never stays in listening.
	const idle = () => {
		listeningRef.current = false;
		setListening(false);
	};
	const onEnd = () => {
		idle();
		const spoke = spokenRef.current;
		spokenRef.current = false;
		const text = options.draftRef.current;
		if (spoke) options.onSpoken(text);
	};
	// iOS reports "nomatch" (not "error") when the recogniser gives up on the audio.
	const onNoMatch = () => {
		idle();
		spokenRef.current = false;
		options.onNoMatch();
	};
	const onSpeechError = (code: string) => {
		if (code === "not-allowed") {
			idle();
			options.setDenied(true);
			options.setTyping(true);
			return;
		}
		if (code === "aborted") return idle();
		// Silence: nothing heard opens the "Didn't catch that" screen; words heard stay and reach the end handler.
		if (code === "no-speech" || code === "speech-timeout") {
			const spoke = spokenRef.current;
			idle();
			if (!spoke) options.onNoMatch();
			return;
		}
		idle();
		options.setFailed(true);
	};
	// Speech listeners keep one reference; they call the latest render's handlers.
	const live = useRef({ onResult, onEnd, onNoMatch, onSpeechError });
	live.current = { onResult, onEnd, onNoMatch, onSpeechError };
	useSpeechRecognitionEvent("result", (e) => speaker === live && live.current.onResult(e.results[0]?.transcript ?? "", e.isFinal));
	useSpeechRecognitionEvent("end", () => speaker === live && live.current.onEnd());
	useSpeechRecognitionEvent("nomatch", () => speaker === live && live.current.onNoMatch());
	useSpeechRecognitionEvent("error", (e) => speaker === live && live.current.onSpeechError(e.error));
	// -2 to 10 from the recognizer, under 0 is silence
	const level = useSharedValue(0);
	useSpeechRecognitionEvent("volumechange", (e) => {
		if (speaker !== live) return;
		level.value = withTiming(Math.min(1, Math.max(0, e.value / 8)), { duration: 120 });
	});

	async function startListening(): Promise<void> {
		if (listeningRef.current) return;
		pendingStop.current = false;
		let p: { granted: boolean; canAskAgain: boolean };
		try {
			p = await ExpoSpeechRecognitionModule.getPermissionsAsync();
			if (!p.granted && p.canAskAgain) p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
		} catch {
			p = { granted: false, canAskAgain: false };
		}
		if (!p.granted) {
			options.setDenied(true);
			options.setTyping(true);
			return;
		}
		// A release before the permission answer cancels the start.
		if (pendingStop.current) return;
		options.setDenied(false);
		options.setFailed(false);
		baseRef.current = options.draftRef.current;
		committedRef.current = "";
		spokenRef.current = false;
		speaker = live;
		listeningRef.current = true;
		setListening(true);
		try {
			const now = new Date();
			ExpoSpeechRecognitionModule.start({
				lang: speechLang,
				interimResults: true,
				continuous: true,
				maxAlternatives: 3,
				contextualStrings: speechHints(getCachedWindowSessions(addDays(now, -60), addDays(now, 60), options.tz) ?? [], now),
				addsPunctuation: true,
				volumeChangeEventOptions: { enabled: true, intervalMillis: 80 },
			});
		} catch {
			listeningRef.current = false;
			setListening(false);
			options.setFailed(true);
		}
	}

	const stopListening = () => {
		pendingStop.current = true;
		if (!listeningRef.current) return;
		// Clear the state even if the native stop throws, so the screen never sits in listening.
		listeningRef.current = false;
		setListening(false);
		try {
			ExpoSpeechRecognitionModule.stop();
		} catch {
			options.setFailed(true);
		}
	};

	// A tap starts and leaves listening on; a hold stops on release. A press while listening stops it.
	const micHold = () => {
		pressedAt.current = Date.now();
		if (listeningRef.current) return stopListening();
		holding.current = true;
		void startListening();
	};
	const micRelease = () => {
		if (!holding.current) return;
		holding.current = false;
		if (releaseStops(Date.now() - pressedAt.current)) stopListening();
	};

	// Leaving the screen turns the mic off, however it was left.
	useEffect(
		() => () => {
			pendingStop.current = true;
			if (!listeningRef.current) return;
			listeningRef.current = false;
			try {
				ExpoSpeechRecognitionModule.abort();
			} catch {}
		},
		[],
	);

	return { listening, level, startListening, micHold, micRelease, stop: stopListening };
}
