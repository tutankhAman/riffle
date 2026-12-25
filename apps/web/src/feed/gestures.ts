export function resolveDrag(dx: number, dy: number) {
	const x = Math.abs(dx),
		y = Math.abs(dy);
	if (y >= 56 && y > x) return dy < 0 ? "next" : "previous";
	if (dx >= 64 && x > 1.35 * y) return "expand";
	return "ignore";
}
