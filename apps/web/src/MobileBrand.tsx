import { type RefObject, useEffect, useRef, useState } from "react";
import { BrandQuote } from "./BrandQuote";

// Discover scrolls inside its snap rail. Library, Stats and Profile scroll the
// document. Compare accumulated travel so small iOS bounce events don't flicker.
export function MobileBrand({ main }: { main: RefObject<HTMLElement | null> }) {
	const [hidden, hide] = useState(false);
	const bar = useRef<HTMLElement>(null);
	useEffect(() => {
		const rail = main.current?.querySelector<HTMLElement>(".rail");
		const target = rail ?? window;
		function position() {
			return rail
				? Math.max(
						0,
						Math.min(rail.scrollTop, rail.scrollHeight - rail.clientHeight),
					)
				: Math.max(
						0,
						Math.min(
							window.scrollY,
							document.documentElement.scrollHeight - window.innerHeight,
						),
					);
		}
		let last = position();
		function update() {
			const top = position();
			if (top > 4 && Math.abs(top - last) < 9) return;
			if (!bar.current?.contains(document.activeElement))
				hide(top > 4 && top > last);
			last = top;
		}
		target.addEventListener("scroll", update, { passive: true });
		return () => target.removeEventListener("scroll", update);
	}, [main]);
	return (
		<header
			ref={bar}
			className="mobile-brand"
			data-hidden={hidden}
			inert={hidden}
		>
			<BrandQuote hidden={hidden} />
		</header>
	);
}
