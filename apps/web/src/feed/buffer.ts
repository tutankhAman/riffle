type Device = {
	deviceMemory?: number;
	connection?: { saveData?: boolean; effectiveType?: string };
};

export function conserve(device: Device = navigator as Device) {
	const network = device.connection;
	return Boolean(
		network?.saveData ||
			/^(slow-2g|2g|3g)$/.test(network?.effectiveType ?? "") ||
			(device.deviceMemory ?? 8) <= 2,
	);
}

export function bufferSize(
	fetchMs: number,
	intervalMs: number,
	saving: boolean,
) {
	const base = saving ? 3 : 5;
	return Math.min(
		10,
		Math.max(base, Math.ceil(fetchMs / Math.max(100, intervalMs)) + 2),
	);
}
