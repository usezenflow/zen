import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Linking, Platform } from "react-native";
import { APK_ASSET, type AvailableUpdate, type GithubRelease, IPA_ASSET, pickUpdate, RELEASES_REPO, versionLabel } from "./app-update-version";

/** GitHub is asked at most this often, across restarts; the last answer is kept with its time. */
const TTL_MS = 15 * 60_000;
const CHECK_KEY = "zenflow.update.check";
const GRANT_READ_URI_PERMISSION = 1;
const APK_MIME = "application/vnd.android.package-archive";

/** Full version including `-beta.N` (see `releaseVersion` in app.config.ts). */
export function installedVersion(): string | undefined {
	const v = Constants.expoConfig?.extra?.releaseVersion;
	return typeof v === "string" ? v : undefined;
}

/** Store build number: the iOS build number or the Android version code. */
export function installedBuild(): string {
	const build = Platform.OS === "ios" ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode;
	return String(build ?? "dev");
}

/** Short git hash of the build, or `dev` for a local build. */
export function installedHash(): string {
	const v = Constants.expoConfig?.extra?.buildHash;
	return typeof v === "string" ? v : "dev";
}

/** Version row text in settings and bug reports. */
export function installedLabel(): string {
	return versionLabel(installedVersion() ?? "dev", installedBuild(), installedHash());
}

async function fetchReleases(): Promise<GithubRelease[] | null> {
	try {
		// A list, not /latest: betas are pre-releases and /latest skips them.
		const res = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=10`, {
			headers: { Accept: "application/vnd.github+json" },
		});
		if (!res.ok) return null;
		const body: unknown = await res.json();
		return Array.isArray(body) ? (body as GithubRelease[]) : null;
	} catch {
		return null;
	}
}

/**
 * The newest release newer than this build, or null. Null on any failure: updating is never blocking,
 * and a failed ask is not kept, so the next one asks again.
 */
export async function checkUpdate(): Promise<AvailableUpdate | null> {
	const current = installedVersion() ?? "";
	let saved: {
		at: number;
		current: string;
		update: AvailableUpdate | null;
	} | null = null;
	try {
		saved = JSON.parse((await AsyncStorage.getItem(CHECK_KEY)) ?? "null");
	} catch {
		// Corrupt: as if never asked.
	}
	if (saved && saved.current === current && Date.now() - saved.at < TTL_MS) return saved.update;
	const releases = await fetchReleases();
	if (!releases) return null;
	const update = pickUpdate(releases, current, Platform.OS === "ios" ? IPA_ASSET : APK_ASSET);
	await AsyncStorage.setItem(CHECK_KEY, JSON.stringify({ at: Date.now(), current, update }));
	return update;
}

/**
 * Android: download the APK, then open the system installer, which asks to confirm and only accepts our signing key.
 * iOS: the .ipa is unsigned, so hand it to SideStore, which installs and re-signs it. Throws when either step fails.
 */
export async function installUpdate(update: AvailableUpdate, onProgress: (pct: number) => void): Promise<void> {
	if (Platform.OS === "ios") {
		await Linking.openURL(`sidestore://install?url=${encodeURIComponent(update.url)}`);
		return;
	}
	const target = `${FileSystem.cacheDirectory}zenflow-update.apk`;
	await FileSystem.deleteAsync(target, { idempotent: true });
	const download = FileSystem.createDownloadResumable(update.url, target, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
		if (totalBytesExpectedToWrite > 0) onProgress(Math.round((totalBytesWritten / totalBytesExpectedToWrite) * 100));
	});
	const result = await download.downloadAsync();
	if (result?.status !== 200) throw new Error(`Download failed (${result?.status ?? "no response"})`);
	await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
		data: await FileSystem.getContentUriAsync(result.uri),
		flags: GRANT_READ_URI_PERMISSION,
		type: APK_MIME,
	});
}
