import { Check, List, RotateCcw, X } from "lucide-react";
import { useId, useRef, useLayoutEffect, useState } from "react";
import type { WindowData } from "./useBook";

export function ChapterMenu({
	contents,
	current,
	fromCard,
	jump,
}: {
	contents: WindowData["contents"] | undefined;
	current: number;
	fromCard: boolean;
	jump: (ordinal: number) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const id = useId();
	const [open, setOpen] = useState(false);
	useLayoutEffect(() => {
		const panel = dialog.current;
		if (!open || !panel) return;
		panel.showModal();
		const item = panel.querySelector<HTMLButtonElement>(
			'[aria-current="location"]',
		);
		item?.focus({ preventScroll: true });
		item?.scrollIntoView({ block: "center" });
	}, [open]);
	const index = contents?.findIndex((c) => c.ordinal === current) ?? -1;
	function choose(ordinal: number) {
		dialog.current?.close();
		jump(ordinal);
	}
	return (
		<>
			<button
				type="button"
				className="volume-contents"
				aria-label="Go to chapter"
				aria-haspopup="dialog"
				aria-controls={id}
				disabled={!contents?.length}
				onClick={() => setOpen(true)}
			>
				<List />
				<span>{contents?.[index]?.chapter ?? "Contents"}</span>
			</button>
			<dialog
				id={id}
				ref={dialog}
				onClose={() => setOpen(false)}
				className="chapter-menu"
				aria-label="Contents"
				onClick={(e) => {
					if (e.target !== e.currentTarget) return;
					const r = e.currentTarget.getBoundingClientRect();
					if (
						e.clientX < r.left ||
						e.clientX > r.right ||
						e.clientY < r.top ||
						e.clientY > r.bottom
					)
						e.currentTarget.close();
				}}
				onKeyDown={(e) => {
					e.stopPropagation();
					const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
					if (!keys.includes(e.key)) return;
					e.preventDefault();
					const rows = Array.from(
						e.currentTarget.querySelectorAll<HTMLButtonElement>("li button"),
					);
					const at = rows.indexOf(document.activeElement as HTMLButtonElement);
					const target =
						e.key === "Home"
							? 0
							: e.key === "End"
								? rows.length - 1
								: at + (e.key === "ArrowDown" ? 1 : -1);
					rows[Math.max(0, Math.min(target, rows.length - 1))]?.focus();
				}}
			>
				<div className="chapter-heading">
					<h2>Contents</h2>
					{index >= 0 && (
						<span>
							{index + 1} of {contents?.length}
						</span>
					)}
					<button
						type="button"
						aria-label="Close contents"
						onClick={() => dialog.current?.close()}
					>
						<X />
					</button>
				</div>
				{fromCard && index >= 0 && (
					<button
						className="chapter-restart"
						type="button"
						onClick={() => choose(current)}
					>
						<RotateCcw />
						Read from chapter start
					</button>
				)}
				<ol>
					{open &&
						contents?.map(({ ordinal, chapter }, i) => (
							<li key={ordinal}>
								<button
									type="button"
									value={ordinal}
									aria-current={ordinal === current ? "location" : undefined}
									onClick={() => choose(ordinal)}
								>
									{!/^chapter\s+/i.test(chapter) && (
										<span aria-hidden="true">
											{String(i + 1).padStart(2, "0")}
										</span>
									)}
									{chapter}
									{ordinal === current && <Check aria-hidden="true" />}
								</button>
							</li>
						))}
				</ol>
			</dialog>
		</>
	);
}
