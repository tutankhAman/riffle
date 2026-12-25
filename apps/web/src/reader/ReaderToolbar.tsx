import { useLayoutEffect, useRef, type ReactNode } from "react";

// Reserve the toolbar's measured height in the article. Once pinned, its
// controls need a viewport-relative focus target, even on long chapters.
export function ReaderToolbar({ children }: { children: ReactNode }) {
	const slot = useRef<HTMLDivElement>(null);
	const bar = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const host = slot.current,
			tools = bar.current;
		if (!host || !tools) return;
		const pin = (resize = false) => {
			const box = host.getBoundingClientRect();
			if (box.top > 0) {
				if (tools.hasAttribute("data-pinned")) {
					tools.removeAttribute("data-pinned");
					tools.style.width = "";
					host.style.height = "";
				}
				return;
			}
			if (!resize && tools.hasAttribute("data-pinned")) return;
			tools.style.width = box.width + "px";
			tools.setAttribute("data-pinned", "");
			host.style.height = tools.getBoundingClientRect().height + "px";
		};
		const onScroll = () => pin();
		// Measure the wrapped toolbar before the parent's resize handler
		// restores the paragraph at its new viewport offset.
		const resize = () => pin(true);
		window.addEventListener("resize", resize);
		const observer = new ResizeObserver(resize);
		observer.observe(host);
		observer.observe(tools);
		window.addEventListener("scroll", onScroll, { passive: true });
		pin();
		return () => {
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", resize);
			observer.disconnect();
		};
	}, []);
	return (
		<div ref={slot}>
			<div ref={bar} className="reader-tools">
				{children}
			</div>
		</div>
	);
}
