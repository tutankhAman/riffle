import { useLayoutEffect, useMemo, useState } from "react";
import type { WindowData } from "./useBook";
import type { Preferences } from "./readingStyles";
import type { Location } from "./pages";

// The API counts Unicode characters. DOM ranges and speech use UTF-16.
export function bookScale(data: WindowData) {
	const total = data.contents.reduce((sum, c) => sum + (c.characters ?? 0), 0);
	let cursor = data.before;
	const starts = data.blocks.map((block) => {
		const start = cursor;
		cursor += Array.from(block.text).length;
		return start;
	});
	return (point: Location) => {
		const i = point.ordinal - (data.blocks[0]?.ordinal ?? 0);
		const block = data.blocks[i],
			start = starts[i];
		if (!block || start === undefined || !total) return;
		const within = Array.from(block.text.slice(0, point.offset)).length;
		return (100 * (start + within)) / total;
	};
}

type Props = {
	data: WindowData | undefined;
	place: Location;
	prefs: Preferences;
	end: boolean;
	minutes: number;
	storyStart: Location | undefined;
	storyEnd: Location | undefined;
	onReturn: () => void;
};
export function BookPosition({
	data,
	place,
	prefs,
	end,
	minutes,
	storyStart,
	storyEnd,
	onReturn,
}: Props) {
	const scale = useMemo(() => data && bookScale(data), [data]);
	// Keep the original marker even after jumping outside the loaded window.
	const [marker, setMarker] = useState<{ start: number; size: number }>();
	const start = storyStart && scale?.(storyStart);
	const finish = storyEnd && scale?.(storyEnd);
	useLayoutEffect(() => {
		if (start !== undefined && finish !== undefined)
			setMarker({ start, size: Math.max(0, finish - start) });
	}, [start, finish]);
	const progress = scale?.(place);
	if (!data || progress === undefined) return null;
	const percent =
		progress === 0
			? "0%"
			: progress < 0.1
				? "<0.1%"
				: progress > 99.9
					? ">99.9%"
					: Number(progress.toFixed(1)) + "%";
	const location = "Paragraph " + (place.ordinal + 1) + " of " + data.total;
	return (
		<>
			<span className="book-location">
				{prefs.progress && <strong>{percent}</strong>}
				{prefs.pageNumbers && (
					<span title={location} aria-label={location}>
						<span className="location-label">Paragraph </span>
						{place.ordinal + 1} / {data.total}
					</span>
				)}
			</span>
			{prefs.progress && (
				<div className="book-track">
					<progress
						aria-label="Book position"
						aria-valuetext={percent + " · " + location}
						value={progress}
						max={100}
					/>
					{marker && (
						<button
							type="button"
							className="story-marker"
							style={{
								left: "clamp(0px, " + marker.start + "%, 100% - 14px)",
								width: marker.size + "%",
							}}
							onClick={onReturn}
							aria-label="Return to highlighted story"
							title="Return to highlighted story"
						/>
					)}
					<span className="book-cursor" style={{ left: progress + "%" }} />
				</div>
			)}
			{prefs.time && (
				<span className="chapter-time">
					{end ? (
						"End of book"
					) : (
						<>
							{minutes} min<span> left in chapter</span>
						</>
					)}
				</span>
			)}
		</>
	);
}
