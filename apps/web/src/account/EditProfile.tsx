import { username, validUsername } from "@riffle/core/username";
import { Camera, Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Portrait } from "../profile/Portrait";
import type { SocialProfile } from "../profile/useSocialProfile";
import { account } from "./port";
import { Remote, UsernameTaken } from "./remote";
import "../friends/dialog.css";
import "./editor.css";

const center = { x: 0, y: 0, zoom: 1 };
const clamp = (value: number, max: number) =>
	Math.max(-max, Math.min(max, value));
function crop(bitmap: ImageBitmap, position: typeof center) {
	const side = Math.min(bitmap.width, bitmap.height) / position.zoom;
	return {
		side,
		x: clamp(position.x, (bitmap.width - side) / 2),
		y: clamp(position.y, (bitmap.height - side) / 2),
	};
}

export default function EditProfile({
	social,
	close,
}: {
	social: SocialProfile | undefined;
	close: () => void;
}) {
	const reader = account instanceof Remote ? account : undefined;
	const [original] = useState(reader?.name ?? "");
	const [name, setName] = useState(original);
	const [bitmap, setBitmap] = useState<ImageBitmap | null>();
	const [position, move] = useState(center);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [draft, setDraft] = useState<string>();
	const [listed, setListed] = useState<boolean>();
	const [taken, setTaken] = useState("");
	const [copied, copy] = useState(false);
	const dialog = useRef<HTMLDialogElement>(null);
	const upload = useRef<HTMLInputElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const drag = useRef<{ x: number; y: number } | null>(null);
	useEffect(() => {
		const panel = dialog.current!;
		panel.showModal();
		return () => panel.close();
	}, []);
	useEffect(() => () => bitmap?.close(), [bitmap]);
	useEffect(() => {
		if (!bitmap) return;
		const ctx = canvas.current!.getContext("2d")!;
		const { x, y, side } = crop(bitmap, position);
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, 384, 384);
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(
			bitmap,
			(bitmap.width - side) / 2 + x,
			(bitmap.height - side) / 2 + y,
			side,
			side,
			0,
			0,
			384,
			384,
		);
	}, [bitmap, position]);
	if (!reader) return null;
	const clean = name.trim();
	const handle = draft ?? social?.handle ?? "";
	const normalized = username(handle);
	const rename = normalized !== (social?.handle ?? "");
	const visible = listed ?? social?.discoverable ?? false;
	const visibilityChanged =
		listed !== undefined && listed !== (social?.discoverable ?? false);
	const invalid = (rename || visible) && !validUsername.test(normalized);
	const duplicate = !!taken && taken === normalized;
	const changed =
		clean !== original || bitmap !== undefined || rename || visibilityChanged;
	const canSave = changed && !!clean && !invalid && !duplicate;
	async function choose(file: File) {
		if (
			!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
			file.size > 5 * 1024 * 1024
		) {
			setError("Choose a JPG, PNG or WebP up to 5 MB.");
			return;
		}
		setBusy(true);
		setError("");
		try {
			const next = await createImageBitmap(file);
			if (!dialog.current) {
				next.close();
				return;
			}
			setBitmap(next);
			move(center);
		} catch {
			setError("This photo couldn’t be opened. Choose another image.");
		} finally {
			setBusy(false);
		}
	}
	function pan(dx: number, dy: number) {
		if (!bitmap) return;
		move((p) => {
			const { side } = crop(bitmap, p);
			const { x, y } = crop(bitmap, {
				...p,
				x: p.x - dx * side,
				y: p.y - dy * side,
			});
			return { x, y, zoom: p.zoom };
		});
	}
	const photo = bitmap === undefined ? reader.image : null;
	return (
		<dialog
			ref={dialog}
			className="journal-dialog profile-dialog"
			aria-labelledby="edit-title"
			onKeyDown={(e) => e.stopPropagation()}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) close();
			}}
		>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					if (!canSave || busy) return;
					setBusy(true);
					setError("");
					try {
						const form = new FormData();
						if (rename) form.set("handle", normalized);
						if (visibilityChanged) form.set("discoverable", String(visible));
						if (clean !== original) form.set("name", clean);
						if (bitmap === null) form.set("photo", "remove");
						if (bitmap) {
							const jpeg = await new Promise<Blob>((resolve, reject) =>
								canvas.current!.toBlob(
									(blob) => (blob ? resolve(blob) : reject(new Error())),
									"image/jpeg",
									0.92,
								),
							);
							form.set("photo", jpeg, "portrait.jpg");
						}
						await reader.editProfile(form);
						close();
					} catch (reason) {
						if (reason instanceof UsernameTaken) {
							setTaken(normalized);
							setBusy(false);
							return;
						}
						setError(
							"Couldn’t save your profile. Your edits are still here. Try again.",
						);
						setBusy(false);
					}
				}}
			>
				<fieldset disabled={busy}>
					<div className="edit-line">
						<h2 id="edit-title">Edit profile</h2>
						<button type="button" aria-label="Close" onClick={close}>
							<X />
						</button>
					</div>
					<div className="edit-portrait">
						{bitmap ? (
							<canvas
								width="384"
								height="384"
								tabIndex={0}
								ref={canvas}
								aria-label="Photo preview. Drag or use arrow keys to reposition."
								onPointerDown={(e) => {
									e.currentTarget.setPointerCapture(e.pointerId);
									drag.current = { x: e.clientX, y: e.clientY };
								}}
								onLostPointerCapture={() => {
									drag.current = null;
								}}
								onPointerMove={(e) => {
									if (!drag.current || busy) return;
									const size = e.currentTarget.clientWidth;
									pan(
										(e.clientX - drag.current.x) / size,
										(e.clientY - drag.current.y) / size,
									);
									drag.current = { x: e.clientX, y: e.clientY };
								}}
								onKeyDown={(e) => {
									if (!e.key.startsWith("Arrow") || busy) return;
									e.preventDefault();
									pan(
										Number(e.key === "ArrowRight") * 0.05 -
											Number(e.key === "ArrowLeft") * 0.05,
										Number(e.key === "ArrowDown") * 0.05 -
											Number(e.key === "ArrowUp") * 0.05,
									);
								}}
							/>
						) : (
							<Portrait
								guest={false}
								name={clean || original}
								avatar={social?.avatar}
								photo={photo}
							/>
						)}
						{bitmap && (
							<>
								<label className="edit-zoom">
									Zoom
									<input
										type="range"
										min="1"
										max="3"
										step=".05"
										value={position.zoom}
										onChange={(e) => {
											const zoom = Number(e.target.value);
											const { x, y } = crop(bitmap, { ...position, zoom });
											move({ zoom, x, y });
										}}
									/>
								</label>
								<small>Drag the photo to reposition it.</small>
							</>
						)}
						<div className="edit-tools">
							<input
								type="file"
								ref={upload}
								hidden
								accept="image/jpeg,image/png,image/webp"
								aria-label="Profile photo"
								onChange={(e) => {
									const file = e.target.files?.[0];
									e.target.value = "";
									if (file) void choose(file);
								}}
							/>
							<button type="button" onClick={() => upload.current?.click()}>
								<Camera />
								{bitmap || photo ? "Change photo" : "Upload photo"}
							</button>
							{(photo || bitmap) && (
								<button
									type="button"
									onClick={() => {
										setBitmap(reader.image ? null : undefined);
										setError("");
									}}
								>
									Remove
								</button>
							)}
						</div>
						{!bitmap && <small>JPG, PNG or WebP · Up to 5 MB</small>}
					</div>
					<label className="edit-name">
						Display name
						<input
							type="text"
							autoComplete="name"
							maxLength={80}
							required
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
					</label>
					<div className="edit-name username-field">
						<label htmlFor="profile-username">Username</label>
						<div className="edit-handle">
							<span aria-hidden="true">@</span>
							<input
								id="profile-username"
								autoComplete="off"
								autoCapitalize="none"
								spellCheck={false}
								maxLength={30}
								value={handle}
								placeholder="yourname"
								aria-invalid={invalid || duplicate}
								aria-describedby="username-help"
								onChange={(e) => {
									setDraft(e.target.value.replace(/^@/, "").toLowerCase());
									copy(false);
									setTaken("");
								}}
							/>
							{normalized && !invalid && (
								<button
									type="button"
									aria-label={copied ? "Copied" : "Copy username"}
									onClick={async () => {
										try {
											await navigator.clipboard.writeText("@" + normalized);
											copy(true);
										} catch {
											setError("Select your username to copy it.");
										}
									}}
								>
									{copied ? <Check /> : <Copy />}
								</button>
							)}
						</div>
						<small
							id="username-help"
							role={invalid || duplicate ? "alert" : undefined}
						>
							{duplicate
								? "That username is taken. Try another."
								: invalid
									? "Start with a letter or number. Use 3–30 letters, numbers, dots, hyphens or underscores."
									: "Friends can find you by your @username."}
						</small>
					</div>
					<label className="edit-discovery">
						<span>
							Show me in suggested readers
							<small>
								Other readers can see your name, username and mutual friend
								count.
							</small>
						</span>
						<input
							type="checkbox"
							role="switch"
							checked={visible}
							onChange={(e) => setListed(e.target.checked)}
						/>
					</label>
					{error && <p role="alert">{error}</p>}
					<div className="edit-footer">
						<button type="button" onClick={close}>
							Cancel
						</button>
						<button type="submit" disabled={!canSave}>
							{busy ? "Working…" : "Save changes"}
						</button>
					</div>
				</fieldset>
			</form>
		</dialog>
	);
}
