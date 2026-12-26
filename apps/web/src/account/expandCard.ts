// Animate the card surface independently so its contents never stretch.
export async function expandCard(card: HTMLFieldSetElement) {
	if (
		matchMedia("(prefers-reduced-motion: reduce)").matches ||
		!card.isConnected
	)
		return;
	const page = card.parentElement!;
	const box = card.getBoundingClientRect();
	const cat = card.querySelector<HTMLImageElement>(".login-tabby")!;
	const start = cat.getBoundingClientRect();
	const flying = cat.cloneNode() as HTMLImageElement;
	flying.className = "travel-tabby";
	const sheet = document.createElement("div");
	sheet.className = "login-expansion";
	page.prepend(sheet, flying);
	page.inert = true;
	const end = flying.getBoundingClientRect();
	const dx = start.left - end.left,
		dy = start.top - end.top;
	const timing = {
		duration: 870,
		easing: "cubic-bezier(.48,0,.22,1)",
		fill: "forwards",
	} as const;
	flying.animate(
		[
			{
				transform: `translate(${dx}px,${dy}px) scale(${start.width / end.width})`,
			},
			{ transform: "none" },
		],
		timing,
	);
	card.animate(
		[
			{ opacity: 1, filter: "blur(0)", transform: "scale(1)" },
			{ opacity: 0, filter: "blur(5px)", transform: "scale(1.16)" },
		],
		{ duration: 490, easing: "ease-in-out", fill: "forwards" },
	);
	const sea = page.querySelector(".book-sea");
	// Freeze the covered layers while the compositor blurs the group.
	for (const animation of sea?.getAnimations({ subtree: true }) ?? [])
		animation.pause();
	sea?.animate([{ filter: "blur(0)" }, { filter: "blur(4px)" }], timing);
	const edges = [
		box.top,
		sheet.offsetWidth - box.right,
		sheet.offsetHeight - box.bottom,
		box.left,
	];
	function frame(progress: number, radius: number) {
		const inset = edges.map((edge) => edge * (1 - progress) + "px").join(" ");
		return { clipPath: `inset(${inset} round ${radius}px)` };
	}
	const expansion = sheet.animate(
		[frame(0, 18), frame(0.5, Math.min(132, box.width * 0.25)), frame(1, 0)],
		timing,
	);
	try {
		await expansion.finished;
	} catch {
		// Navigation can interrupt the transition.
	} finally {
		page.inert = false;
		sheet.remove();
		flying.remove();
	}
}
