import { X } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import "./dialog.css";

export function JournalDialog({
	title,
	onClose,
	children,
}: {
	title: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const panel = useRef<HTMLDialogElement>(null);
	const id = useId();
	useLayoutEffect(() => {
		const dialog = panel.current;
		dialog?.showModal();
		return () => dialog?.close();
	}, []);
	return (
		<dialog
			ref={panel}
			className="journal-dialog"
			aria-labelledby={id}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onKeyDown={(event) => event.stopPropagation()}
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
		>
			<div className="journal-sheet">
				<div className="friends-row">
					<h2 id={id}>{title}</h2>
					<button
						type="button"
						className="friends-icon"
						onClick={onClose}
						aria-label="Close"
					>
						<X aria-hidden="true" />
					</button>
				</div>
				{children}
			</div>
		</dialog>
	);
}
