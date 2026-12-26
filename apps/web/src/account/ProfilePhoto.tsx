import { ImageIcon, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { AccountPort } from "./port";
import "./photo.css";

async function square(file: File) {
	const source = await createImageBitmap(file);
	try {
		const side = Math.min(source.width, source.height);
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 384;
		const ctx = canvas.getContext("2d")!;
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, 384, 384);
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(
			source,
			(source.width - side) / 2,
			(source.height - side) / 2,
			side,
			side,
			0,
			0,
			384,
			384,
		);
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) => (blob ? resolve(blob) : reject(new Error())),
				"image/jpeg",
				0.92,
			),
		);
	} finally {
		source.close();
	}
}

export function ProfilePhoto({
	reader,
	onBusy,
}: {
	reader: AccountPort;
	onBusy?: (busy: boolean) => void;
}) {
	const upload = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [image, setImage] = useState(reader.image);
	async function change(file?: File) {
		if (busy) return;
		if (
			file &&
			(!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
				file.size > 5 * 1024 * 1024)
		) {
			setError("Choose a JPG, PNG or WebP up to 5 MB.");
			return;
		}
		setError("");
		setBusy(true);
		onBusy?.(true);
		try {
			const photo = file ? await square(file).catch(() => null) : undefined;
			if (photo === null) {
				setError("This image couldn’t be opened. Try another photo.");
				return;
			}
			await reader.changePhoto(photo);
			setImage(reader.image);
		} catch {
			setError("Couldn’t save your photo. Please try again.");
		} finally {
			setBusy(false);
			onBusy?.(false);
		}
	}
	return (
		<div className="photo-editor">
			<div className="photo-frame">
				{image ? (
					<img src={image} alt="Profile" />
				) : (
					<ImageIcon aria-hidden="true" />
				)}
			</div>
			<div>
				<div className="photo-tools">
					<input
						ref={upload}
						type="file"
						accept="image/jpeg,image/png,image/webp"
						hidden
						aria-label="Profile photo"
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file) void change(file);
						}}
					/>
					<button
						type="button"
						disabled={busy}
						onClick={() => upload.current?.click()}
					>
						<Upload aria-hidden="true" />
						{busy ? "Saving…" : image ? "Change photo" : "Upload photo"}
					</button>
					{image && (
						<button type="button" disabled={busy} onClick={() => void change()}>
							Remove
						</button>
					)}
				</div>
				<small>JPG, PNG or WebP · Up to 5 MB</small>
				{error && <p role="alert">{error}</p>}
			</div>
		</div>
	);
}
