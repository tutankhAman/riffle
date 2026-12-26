import { z } from "zod";

export const minPasswordLength = 12;
export const maxPasswordLength = 128;

export const signUpSchema = z
	.object({
		name: z.string().trim().min(1, "Enter your name."),
		email: z.email("Enter a valid email address."),
		password: z
			.string()
			.min(minPasswordLength, `Use at least ${minPasswordLength} characters.`)
			.max(maxPasswordLength, `Use at most ${maxPasswordLength} characters.`),
		confirmPassword: z.string().min(1, "Re-enter your password."),
	})
	.refine(({ password, confirmPassword }) => password === confirmPassword, {
		path: ["confirmPassword"],
		message: "The passwords don’t match. Try again.",
	});
