import { Columns3, RectangleVertical } from "lucide-react";
import { useState } from "react";

const key = "riffle:discover-zen";

export function useZenMode() {
	const [zen, setValue] = useState(() => {
		try {
			return localStorage.getItem(key) === "true";
		} catch {
			return false;
		}
	});
	function setZen(value: boolean) {
		setValue(value);
		try {
			localStorage.setItem(key, String(value));
		} catch {
			// Keep the choice for this session if storage is disabled.
		}
	}
	return { zen, setZen };
}

export function ViewToggle({ zen, setZen }: ReturnType<typeof useZenMode>) {
	return (
		<div className="view-toggle" role="group" aria-label="Discover layout">
			<button type="button" aria-pressed={!zen} onClick={() => setZen(false)}>
				<Columns3 aria-hidden="true" />
				Detailed
			</button>
			<button type="button" aria-pressed={zen} onClick={() => setZen(true)}>
				<RectangleVertical aria-hidden="true" />
				Zen
			</button>
		</div>
	);
}
