import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APK_ASSET, type GithubRelease, IPA_ASSET, notesOf, pickUpdate, RELEASES_REPO } from "../app-update-version";

const asset = (name: string, host = "https://github.com/usezenflow/zen/releases/download/") => ({
	name,
	browser_download_url: `${host}v1/${name}`,
	size: 1000,
});
const release = (tag: string, body: string | null, assets = [asset(APK_ASSET), asset(IPA_ASSET)]): GithubRelease => ({
	tag_name: tag,
	html_url: `https://github.com/usezenflow/zen/releases/tag/${tag}`,
	body,
	assets,
});

describe("notesOf", () => {
	it("keeps the changelog bullets without the commit hash", () => {
		expect(notesOf("## 2.4.0\n\n- 1a2b3c4: Đăng nhập bằng mã sinh viên\n- Lịch ôn theo hình thức thi\nText line")).toEqual([
			"Đăng nhập bằng mã sinh viên",
			"Lịch ôn theo hình thức thi",
		]);
	});
});

describe("pickUpdate", () => {
	it("looks where the release workflow publishes", () => {
		const ci = readFileSync(".github/workflows/mobile.yml", "utf8");
		expect(ci).toContain(APK_ASSET);
		expect(ci).toContain(IPA_ASSET);
		expect(RELEASES_REPO).toBe("usezenflow/zen");
	});

	it("offers the newest newer release with this platform's asset", () => {
		const update = pickUpdate([release("v26.0.0-beta.4", "- Mới"), release("v26.0.0-beta.5", "- Hơn nữa")], "26.0.0-beta.3", IPA_ASSET);
		expect(update).toMatchObject({
			version: "26.0.0-beta.5",
			url: `https://github.com/usezenflow/zen/releases/download/v1/${IPA_ASSET}`,
			notes: ["Hơn nữa"],
		});
	});

	it("returns null when the installed build is the newest", () => {
		expect(pickUpdate([release("v26.0.0-beta.3", null)], "26.0.0-beta.3", APK_ASSET)).toBeNull();
	});

	it("refuses a download that is not from our releases", () => {
		const foreign = release("v26.0.0-beta.9", null, [asset(APK_ASSET, "https://example.com/")]);
		expect(pickUpdate([foreign], "26.0.0-beta.3", APK_ASSET)).toBeNull();
	});

	it("skips drafts", () => {
		expect(pickUpdate([{ ...release("v26.0.0", null), draft: true }], "26.0.0-beta.3", APK_ASSET)).toBeNull();
	});
});
