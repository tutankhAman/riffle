// Includes the original generated handles (name plus a ten-digit hex suffix).
export const validUsername = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export function username(value: string) {
	return value.trim().replace(/^@/, "").toLowerCase();
}
