export function resolveDrag(dx: number, dy: number) {
	const x = Math.abs(dx),
		y = Math.abs(dy);
	if (y >= 56 && y > x) return dy < 0 ? "next" : "previous";
	if (dx <= -64 && x > 1.35 * y) return "expand";
	return "ignore";
}

// Find the slide covering the viewport midpoint. Measured offsets also handle
// large-text cards and recall explanations that extend past one screen.
export function landingIndex(rail: HTMLElement) {
	const middle = rail.scrollTop + rail.clientHeight / 2;
	let low = 0;
	let high = rail.children.length;
	while (low + 1 < high) {
		const mid = Math.floor((low + high) / 2);
		const node = rail.children[mid] as HTMLElement;
		if (node.offsetTop <= middle) low = mid;
		else high = mid;
	}
	return low;
}
