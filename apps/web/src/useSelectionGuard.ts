import { useEffect, type RefObject } from "react";
// A native handle can briefly collapse the selection before pointerup.
// Once selection starts, that gesture can never turn a page.
export function useSelectionGuard<T>(start: RefObject<T | null>) {
	useEffect(() => {
		const cancel = () => {
			start.current = null;
		};
		const selection = () => {
			if (window.getSelection()?.isCollapsed === false) cancel();
		};
		document.addEventListener("selectionchange", selection);
		document.addEventListener("contextmenu", cancel);
		return () => {
			document.removeEventListener("selectionchange", selection);
			document.removeEventListener("contextmenu", cancel);
		};
	}, [start]);
}
