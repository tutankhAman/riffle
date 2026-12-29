import { useState } from "react";
import { artUrl } from "./art";
import { coverWidths } from "./variants.json";

const widths = new Map(Object.entries(coverWidths));

// Let lazy images use their actual layout width. Keep a local fallback if
// the original fails, including when a browser switches sources after resize.
export function ResponsiveCover({
	id,
	src,
	onError,
}: {
	id: string;
	src: string;
	onError: () => void;
}) {
	const [unavailable, setUnavailable] = useState<string>();
	const full = artUrl(id, "covers");
	const width = widths.get(id);
	const sources =
		full && width && src !== full && unavailable !== full
			? src + " 160w, " + full + " " + width + "w"
			: undefined;
	return (
		<img
			alt=""
			draggable={false}
			loading="lazy"
			sizes={sources ? "auto, 150px" : undefined}
			srcSet={sources}
			src={src}
			onError={(event) => {
				if (sources && event.currentTarget.currentSrc === full)
					setUnavailable(full);
				else onError();
			}}
		/>
	);
}
