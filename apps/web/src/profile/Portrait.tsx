import { useState, useEffect, useRef } from "react";
import tabby from "../account/stretching-tabby.webp";
import portraits from "../friends/readers.webp";
export function useImageFailure() {
	const [failed, setFailed] = useState<string>();
	const retried = useRef<string | undefined>(undefined);
	useEffect(() => {
		if (!failed) return;
		const retry = () => {
			retried.current = failed;
			setFailed(undefined);
		};
		// The connection can return before the offline image error reaches React.
		if (navigator.onLine && retried.current !== failed) {
			retry();
			return;
		}
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, [failed]);
	return [failed, setFailed] as const;
}

export function Portrait({
	guest,
	photo,
	avatar,
	name,
}: {
	guest: boolean;
	photo: string | null | undefined;
	avatar: number | undefined;
	name: string;
}) {
	const [failed, setFailed] = useImageFailure();
	if (guest)
		return (
			<img
				loading="lazy"
				fetchPriority="low"
				src={tabby}
				className="journal-mascot"
				width="108"
				height="108"
				alt=""
			/>
		);
	if (photo && photo !== failed)
		return (
			<img
				src={photo}
				onError={() => setFailed(photo)}
				className="journal-photo"
				alt=""
			/>
		);
	return (
		<span
			className="journal-photo"
			aria-hidden="true"
			style={
				avatar === undefined
					? undefined
					: {
							backgroundImage: "url(" + portraits + ")",
							backgroundPosition:
								((avatar % 4) * 100) / 3 +
								"% " +
								(Math.floor(avatar / 4) * 100) / 3 +
								"%",
						}
			}
		>
			{avatar === undefined ? Array.from(name)[0]?.toUpperCase() : null}
		</span>
	);
}
