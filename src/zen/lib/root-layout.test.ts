import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// expo-router puts an unknown child's type into a string; a fragment's type is a Symbol, so the app dies at launch.
test("the root Stack has no fragment children", () => {
	const source = readFileSync("src/app/_layout.tsx", "utf8");
	const stack = source.slice(source.indexOf("<Stack screenOptions"), source.indexOf("</Stack>"));
	expect(stack).toContain("<Stack.Screen");
	expect(stack).not.toMatch(/<>|<(React\.)?Fragment/);
});
