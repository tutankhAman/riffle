import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { openLink } from "../navigation";
import { PrivateCover } from "./PrivateCover";
import { defaults, type Item } from "./private";
import "./cardProgress.css";

// A shelf refresh can skip batches. Animate only the two observed states.
function Step({ label }: { label: string }) {
	const [lines, setLines] = useState({ current: label, previous: "" });
	if (lines.current !== label)
		setLines({ current: label, previous: lines.current });
	return (
		<h1 aria-label={label}>
			<span key={label} data-previous={lines.previous}>
				{label}
			</span>
		</h1>
	);
}

export function CardProgress({
	item,
	retry,
	explore,
	canAnalyze,
	busy,
}: {
	item: Item;
	retry: () => void;
	explore: () => void;
	canAnalyze: boolean;
	busy: boolean;
}) {
	if (!item.cardInfo) return null;
	const { count, target, status, cost, reason } = item.cardInfo;
	const details = item.details ?? defaults(item.title);
	const ready = status === "ready";
	const failed = status === "failed";
	const batches = Array.from(
		{ length: Math.ceil(target / 5) },
		(_, i) => i * 5,
	);
	const label = ready
		? "Your book is ready"
		: failed
			? "Card creation paused"
			: `Creating cards ${count + 1}–${Math.min(count + 5, target)}`;
	return (
		<section className="card-progress">
			<div className="progress-book">
				<PrivateCover details={details} />
				{ready && (
					<svg aria-hidden="true" className="progress-seal" viewBox="0 0 54 54">
						<circle
							fill="#188555"
							cx="27"
							cy="27"
							r="25"
							stroke="#fffdf8"
							strokeWidth="4"
						/>
						<path
							d="M16 27 L24 35 L38 19"
							stroke="white"
							strokeWidth="4.4"
							strokeLinecap="round"
							strokeLinejoin="round"
							fill="none"
							pathLength="1"
							strokeDasharray="1"
						/>
					</svg>
				)}
			</div>
			<div className="progress-title">
				{details.title}
				{details.author && ` · ${details.author}`}
			</div>
			<div role="status" aria-atomic="true">
				<Step label={label} />
				{!ready && (
					<div className="progress-track" aria-hidden="true">
						{batches.map((start) => (
							<span key={start}>
								<span
									style={{
										transform: `scaleX(${Math.min(1, Math.max(0, (count - start) / 5))})`,
									}}
								/>
							</span>
						))}
					</div>
				)}
				<div className="progress-caption">
					{count} of {target} cards
					{ready
						? " ready in Discover"
						: failed
							? ` · ${reason || "Interrupted"}`
							: " ready"}
					{cost > 0 && ` · ≈ ₹${(cost / 1e6).toFixed(2)}`}
				</div>
				{failed && !canAnalyze && (
					<p>Card creation is offline. You can still read this book.</p>
				)}
			</div>
			<div className="progress-actions">
				{ready && (
					<button type="button" className="primary" onClick={explore}>
						Explore cards <ArrowRight aria-hidden="true" />
					</button>
				)}
				{failed && (
					<button
						type="button"
						className="primary"
						onClick={retry}
						disabled={!canAnalyze || busy}
					>
						{busy ? "Retrying…" : "Retry cards"}
					</button>
				)}
				<a href={`#/imports/${item.id}`} onClick={openLink}>
					{status === "working" ? (
						<>
							Start reading while we finish{" "}
							<ArrowRight size={17} aria-hidden="true" />
						</>
					) : (
						"Read book"
					)}
				</a>
			</div>
		</section>
	);
}
