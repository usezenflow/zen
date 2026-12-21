/** Rejects with `Error("timeout")` if `p` has not settled within `ms`. OS prompts can hang forever. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error("timeout")), ms);
	});
	return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}
