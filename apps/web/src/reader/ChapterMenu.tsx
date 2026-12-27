import { Check, ChevronDown, List, RotateCcw, X } from "lucide-react";
import {
	useId,
	useRef,
	useLayoutEffect,
	useState,
	type ReactNode,
} from "react";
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
	const index = contents?.findIndex((c) => c.ordinal === current) ?? -1;
	return (
		<ReaderMenu
			style="volume-contents"
			label="Go to chapter"
			title="Contents"
			disabled={!contents?.length}
			trigger={
				<>
					<List />
					<span>{contents?.[index]?.chapter ?? "Contents"}</span>
				</>
			}
			info={
				index >= 0 && (
					<span>
						{index + 1} of {contents?.length}
					</span>
				)
			}
		>
			{(close) => {
				function choose(ordinal: number) {
					close();
					jump(ordinal);
				}
				return (
					<>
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
							{contents?.map(({ ordinal, chapter }, i) => (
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
					</>
				);
			}}
		</ReaderMenu>
	);
}
function ReaderMenu({
	title,
	trigger,
	label,
	style,
	disabled,
	info,
	children,
}: {
	title: string;
	trigger: ReactNode;
	label: string;
	style: string;
	disabled?: boolean;
	info?: ReactNode;
	children: (close: () => void) => ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const id = useId();
	const [open, setOpen] = useState(false);
	useLayoutEffect(() => {
		const panel = dialog.current;
		if (!open || !panel) return;
		panel.showModal();
		const anchor = button.current;
		const toolbar = anchor?.closest(".volume-bar");
		const anchored =
			anchor && toolbar && panel.matches(".volume-bar > .language-menu");
		const position = () => {
			if (!anchored) return;
			const box = anchor.getBoundingClientRect();
			panel.style.setProperty("--language-top", box.bottom + 6 + "px");
			panel.style.setProperty("--language-left", box.left + "px");
		};
		position();
		const item = panel.querySelector<HTMLButtonElement>(
			'[aria-current="location"]',
		);
		item?.focus({ preventScroll: true });
		item?.scrollIntoView({ block: "center" });
		if (!anchored) return;
		const observer = new ResizeObserver(position);
		observer.observe(toolbar);
		observer.observe(anchor);
		window.addEventListener("resize", position);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", position);
		};
	}, [open]);
	return (
		<>
			<button
				type="button"
				ref={button}
				className={style}
				aria-label={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={id}
				disabled={disabled}
				onClick={() => setOpen(true)}
			>
				{trigger}
			</button>
			<dialog
				id={id}
				ref={dialog}
				onClose={(event) => {
					event.stopPropagation();
					setOpen(false);
				}}
				className={
					style === "volume-contents"
						? "chapter-menu"
						: "chapter-menu language-menu"
				}
				aria-label={title}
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
					<h2>{title}</h2>
					{info}
					<button
						type="button"
						aria-label={"Close " + title.toLowerCase()}
						onClick={() => dialog.current?.close()}
					>
						<X />
					</button>
				</div>
				{open && children(() => dialog.current?.close())}
			</dialog>
		</>
	);
}

export function LanguageMenu({
	value,
	options,
	label,
	onChange,
}: {
	value: string;
	options: { value: string; name: string }[];
	label: string;
	onChange: (value: string) => void;
}) {
	return (
		<ReaderMenu
			style="language-trigger"
			title={label}
			label={label}
			trigger={
				<>
					{options.find((o) => o.value === value)?.name ?? "Original"}
					<ChevronDown aria-hidden="true" />
				</>
			}
		>
			{(close) => (
				<ol>
					{options.map((option) => (
						<li key={option.value}>
							<button
								type="button"
								aria-current={option.value === value ? "location" : undefined}
								onClick={() => {
									close();
									if (option.value !== value) onChange(option.value);
								}}
							>
								{option.name}
								{option.value === value && <Check aria-hidden="true" />}
							</button>
						</li>
					))}
				</ol>
			)}
		</ReaderMenu>
	);
}
