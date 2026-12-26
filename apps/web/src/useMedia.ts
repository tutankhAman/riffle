import { useState, useEffect } from "react";
export function useMedia(query: string) {
	const [matches, setMatches] = useState(() => matchMedia(query).matches);
	useEffect(() => {
		const media = matchMedia(query);
		const update = () => setMatches(media.matches);
		update();
		media.addEventListener("change", update);
		return () => media.removeEventListener("change", update);
	}, [query]);
	return matches;
}

export const phoneQuery =
	"(max-width: 600px), (pointer: coarse) and (max-width: 980px) and (max-height: 500px)";
