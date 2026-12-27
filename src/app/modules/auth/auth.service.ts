import crypto from "node:crypto";
import path from "node:path";
import bcrypt from "bcryptjs";
import ejs from "ejs";
import httpStatus from "http-status";
import type { JwtPayload, SignOptions } from "jsonwebtoken";

import {
	AuthProvider,
	Role,
	UserStatus,
} from "../../../generated/prisma/enums";
import config from "../../config";
import {
	createUserGoogleClient,
	googleClient,
	isGoogleAuthConfigured,
} from "../../lib/googleAuth";
import { transporter } from "../../lib/nodemailer";
import { prisma } from "../../lib/prisma";
import { redisClient } from "../../lib/redis";
import { AppError } from "../../utils/AppError";
import { jwtUtils } from "../../utils/jwt";
import type {
	IForgotPasswordPayload,
	IGoogleLoginPayload,
	ILoginUserPayload,
	IRegisterCustomerPayload,
	IRequestUser,
	IResendOtpPayload,
	IResetPasswordPayload,
	IVerifyEmailPayload,
} from "./auth.interface";

const registerCustomer = async (payload: IRegisterCustomerPayload) => {
	const { name, password, contactNumber } = payload;

	const email = payload.email.trim().toLowerCase();

	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (isUserExists) {
		throw new AppError(
			httpStatus.CONFLICT,
			"User with this email already exists",
		);
	}

	const hashedPassword = await bcrypt.hash(
		password,
		Number(config.bcrypt_salt_rounds),
	);

	// // Store OTP and user data in Redis with expiration
	// const expirationInSeconds = 5 * 60;

	// // Generate a random OTP and store it in Redis with an expiration time
	// const otpKey = `customer-registration-otp:${email}`;
	// const otpValue = crypto.randomInt(100000, 1000000).toString();

	// await redisClient.set(otpKey, otpValue, {
	// 	expiration: {
	// 		type: "EX",
	// 		value: expirationInSeconds,
	// 	},
	// });

	// // Store user (customer) data in Redis with an expiration time
	// const customerRegistrationKey = `customer-registration-data:${email}`;
	// const redisUSerDataPayload = {
	// 	name,
	// 	email,
	// 	password: hashedPassword,
	// 	customer: customerData,
	// };

	// await redisClient.set(
	// 	customerRegistrationKey,
	// 	JSON.stringify(redisUSerDataPayload),
	// 	{
	// 		expiration: {
	// 			type: "EX",
	// 			value: expirationInSeconds,
	// 		},
	// 	},
	// );

	// The OTP expires in 2 minutes but the pending registration data
	// stays valid for 5 minutes so the user can still resend a new OTP
	// after the current one expires.
	const otpExpirationInSeconds = 2 * 60;
	const registrationSessionExpirationInSeconds = 5 * 60;
	const otpExpiresAt = new Date(
		Date.now() + otpExpirationInSeconds * 1000,
	).toISOString();

	// Generate a random OTP and store it in Redis with an expiration time
	const otpKey = `customer-registration-otp:${email}`;
	const otpValue = crypto.randomInt(100000, 1000000).toString();

	//! This condition is added for development purpose only.
	if (config.node_env === "development") {
		console.log(`[dev] OTP ${email} : ${otpValue}`);
	}

	await redisClient.set(otpKey, otpValue, {
		expiration: {
			type: "EX",
			value: otpExpirationInSeconds,
		},
	});

	// Store user (customer) data in Redis with an expiration time
	const customerRegistrationKey = `customer-registration-data:${email}`;
	const redisUSerDataPayload = {
		name,
		email,
		password: hashedPassword,
		contactNumber,
	};

	await redisClient.set(
		customerRegistrationKey,
		JSON.stringify(redisUSerDataPayload),
		{
			expiration: {
				type: "EX",
				value: registrationSessionExpirationInSeconds,
			},
		},
	);

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/registration-otp.ejs",
	);

	const templateData = {
		name,
		email,
		otp: otpValue,
		expirationInMinutes: otpExpirationInSeconds / 60,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: email,
		subject: "Verify Your Email - Field Nexus",
		html,
	});

	return {
		expiresIn: otpExpirationInSeconds,
		expiresAt: otpExpiresAt,
		sessionExpiresIn: registrationSessionExpirationInSeconds,
	};
};

const resendRegistrationOtp = async (payload: IResendOtpPayload) => {
	const email = payload.email.trim().toLowerCase();

	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (isUserExists) {
		throw new AppError(
			httpStatus.CONFLICT,
			"User with this email already exists",
		);
	}

	const customerRegistrationKey = `customer-registration-data:${email}`;

	const redisCustomerData = await redisClient.get(customerRegistrationKey);

	if (!redisCustomerData) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Registration session has expired. Please register again.",
		);
	}

	const customerPayload: IRegisterCustomerPayload =
		JSON.parse(redisCustomerData);

	const otpKey = `customer-registration-otp:${email}`;
	const otpValue = crypto.randomInt(100000, 1000000).toString();

	const otpExpirationInSeconds = 2 * 60;
	const registrationSessionExpirationInSeconds = 5 * 60;
	const otpExpiresAt = new Date(
		Date.now() + otpExpirationInSeconds * 1000,
	).toISOString();

	//! This condition is added for development purpose only.
	if (config.node_env === "development") {
		console.log(`[dev] OTP ${email} : ${otpValue}`);
	}

	await redisClient.set(otpKey, otpValue, {
		expiration: {
			type: "EX",
			value: otpExpirationInSeconds,
		},
	});

	// Refresh the pending registration session so the user can keep
	// resending a fresh OTP within the 5 minute session window.
	await redisClient.expire(
		customerRegistrationKey,
		registrationSessionExpirationInSeconds,
	);

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/registration-otp.ejs",
	);

	const templateData = {
		name: customerPayload.name,
		email,
		otp: otpValue,
		expirationInMinutes: otpExpirationInSeconds / 60,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: email,
		subject: "Verify Your Email - Field Nexus",
		html,
	});

	return {
		expiresIn: otpExpirationInSeconds,
		expiresAt: otpExpiresAt,
		sessionExpiresIn: registrationSessionExpirationInSeconds,
	};
};

const verifyCustomerEmail = async (payload: IVerifyEmailPayload) => {
	const otp = payload.otp.trim();
	const email = payload.email.trim().toLowerCase();

	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (isUserExists?.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (isUserExists?.emailVerified) {
		throw new AppError(httpStatus.BAD_REQUEST, "Email is already verified");
	}

	if (isUserExists?.isDeleted || isUserExists?.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	const otpKey = `customer-registration-otp:${email}`;

	const redisOtp = await redisClient.get(otpKey);

	if (!redisOtp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP is expired or invalid");
	}

	if (redisOtp !== otp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP is not valid");
	}

	await redisClient.del(otpKey);

	const customerRegistrationKey = `customer-registration-data:${email}`;

	const redisCustomerData = await redisClient.get(customerRegistrationKey);

	if (!redisCustomerData) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Customer registration data is missing",
		);
	}

	const customerPayload: IRegisterCustomerPayload =
		JSON.parse(redisCustomerData);

	const createdUser = await prisma.user.create({
		data: {
			name: customerPayload.name,
			email: customerPayload.email,
			password: customerPayload.password,
			role: Role.CUSTOMER,
			status: UserStatus.ACTIVE,
			emailVerified: true,
			customer: {
				create: {
					name: customerPayload.name,
					email: customerPayload.email,
					contactNumber: customerPayload?.contactNumber || "",
				},
			},
		},
		omit: { password: true },
		include: { customer: true },
	});

	await redisClient.del(customerRegistrationKey);

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/welcome-email.ejs",
	);

	const templateData = {
		name: createdUser.name,
		email: createdUser.email,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: createdUser.email,
		subject: "Welcome to Field Nexus - Your Account is Verified",
		html,
	});

	const { customer, ...user } = createdUser;
	const jwtPayload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const accessToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_access_secret,
		config.jwt_access_expires_in as SignOptions,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in as SignOptions,
	);

	return {
		user,
		customer,
		accessToken,
		refreshToken,
	};
};

const loginUser = async (payload: ILoginUserPayload) => {
	const { password } = payload;
	const email = payload.email.trim().toLowerCase();

	const user = await prisma.user.findUnique({
		where: { email },
	});

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	if (user.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (user.isDeleted || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	if (user.password === null && user.googleId !== null) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"User already registered with Google. Please try to login using Google.",
		);
	}

	const isPasswordMatched = await bcrypt.compare(
		password,
		user.password as string,
	);

	if (!isPasswordMatched) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid credentials");
	}

	if (user.needPasswordChange) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"Temporary password requires a change. Please use the forgot password option to set a permanent password before logging in.",
		);
	}

	const jwtPayload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const accessToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_access_secret,
		config.jwt_access_expires_in as SignOptions,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in as SignOptions,
	);

	return {
		accessToken,
		refreshToken,
	};
};

const getMe = async (user: IRequestUser) => {
	const isUserExists = await prisma.user.findUnique({
		where: {
			id: user.userId,
		},
		include: {
			customer: true,
		},
		omit: {
			password: true,
		},
	});

	if (!isUserExists) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return isUserExists;
};

const refreshToken = async (token: string) => {
	const verifiedRefreshToken = jwtUtils.verifyToken(
		token,
		config.jwt_refresh_secret,
	);

	if (!verifiedRefreshToken.success || !verifiedRefreshToken.data) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			config.node_env === "development"
				? (verifiedRefreshToken.error ?? "Invalid refresh token")
				: "Invalid refresh token",
		);
	}

	const data = verifiedRefreshToken.data as JwtPayload;

	const user = await prisma.user.findUnique({
		where: { id: data.userId },
	});

	if (!user || user.isDeleted || user.status !== UserStatus.ACTIVE) {
		throw new AppError(httpStatus.NOT_FOUND, "User is inactive or not found");
	}

	const jwtPayload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const accessToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_access_secret,
		config.jwt_access_expires_in as SignOptions,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in as SignOptions,
	);

	return {
		accessToken,
		refreshToken,
	};
};

const googleLogin = async (payload: IGoogleLoginPayload) => {
	if (!isGoogleAuthConfigured) {
		throw new AppError(
			httpStatus.SERVICE_UNAVAILABLE,
			"Google sign-in is not configured",
		);
	}

	let tokenInfo: Awaited<ReturnType<typeof googleClient.getTokenInfo>>;
	let profile: {
		sub?: string;
		email?: string;
		email_verified?: boolean;
		name?: string;
	};

	try {
		tokenInfo = await googleClient.getTokenInfo(payload.accessToken);
	} catch {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Invalid or expired Google access token",
		);
	}

	if (tokenInfo.aud !== config.google_client_id) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Google access token was issued for a different client",
		);
	}

	try {
		profile = (
			await createUserGoogleClient(payload.accessToken).request<{
				sub?: string;
				email?: string;
				email_verified?: boolean;
				name?: string;
			}>({
				url: "https://openidconnect.googleapis.com/v1/userinfo",
			})
		).data;
	} catch {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Unable to retrieve Google account information",
		);
	}

	const googleId = profile.sub || tokenInfo.user_id || tokenInfo.sub;
	const email = profile.email?.trim().toLowerCase();
	const name =
		profile.name?.trim() || email?.split("@")[0] || "Field Nexus User";

	if (!googleId || !email) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Google account information is incomplete",
		);
	}

	if (profile.email_verified !== true) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Google email address is not verified",
		);
	}

	const ifCustomerExistsWithGoogleAuth = await prisma.user.findUnique({
		where: {
			email,
			role: Role.CUSTOMER,
			googleId,
		},
	});

	let user = ifCustomerExistsWithGoogleAuth;

	if (!ifCustomerExistsWithGoogleAuth) {
		const ifCustomerExistsWithCredentials = await prisma.user.findUnique({
			where: {
				email,
				role: Role.CUSTOMER,
				authProvider: AuthProvider.CREDENTIAL,
			},
		});

		if (ifCustomerExistsWithCredentials) {
			if (!ifCustomerExistsWithCredentials.emailVerified) {
				throw new AppError(
					httpStatus.BAD_REQUEST,
					"User email is not verified",
				);
			}

			if (ifCustomerExistsWithCredentials.status === UserStatus.BLOCKED) {
				throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
			}

			if (
				ifCustomerExistsWithCredentials.isDeleted ||
				ifCustomerExistsWithCredentials.status === UserStatus.DELETED
			) {
				throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
			}

			user = await prisma.user.update({
				where: {
					id: ifCustomerExistsWithCredentials.id,
				},
				data: {
					googleId,
				},
			});

			const templatePath = path.join(
				process.cwd(),
				"src/app/templates/inform-google-sign-in-enabled.ejs",
			);

			const templateData = {
				name: user.name,
				email: user.email,
			};

			const html = await ejs.renderFile(templatePath, templateData);

			await transporter.sendMail({
				from: config.email_sender,
				to: user.email,
				subject: "Google Sign-In Enabled - Field Nexus",
				html,
			});
		} else {
			// Google Register Customer
			user = await prisma.user.create({
				data: {
					name,
					email,
					role: Role.CUSTOMER,
					googleId,
					authProvider: AuthProvider.GOOGLE,
					emailVerified: true,
					customer: {
						create: {
							name,
							email,
						},
					},
				},
			});

			const templatePath = path.join(
				process.cwd(),
				"src/app/templates/welcome-email.ejs",
			);

			const templateData = {
				name: user.name,
				email: user.email,
			};

			const html = await ejs.renderFile(templatePath, templateData);

			await transporter.sendMail({
				from: config.email_sender,
				to: user.email,
				subject: "Welcome to Field Nexus - Your Account is Verified",
				html,
			});
		}
	}

	if (!user) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found or created");
	}

	if (user.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (user.isDeleted || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	const jwtPayload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const accessToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_access_secret,
		config.jwt_access_expires_in as SignOptions,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in as SignOptions,
	);

	return {
		accessToken,
		refreshToken,
	};
};

const forgotPassword = async (payload: IForgotPasswordPayload) => {
	const { email } = payload;
	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (!isUserExists) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	if (isUserExists.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (!isUserExists.emailVerified) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Your email is not verified. Please verify your email.",
		);
	}

	if (isUserExists.isDeleted || isUserExists.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	if (isUserExists.role === Role.ADMIN) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"Admin password reset is not allowed. Please contact a super admin.",
		);
	}

	if (
		isUserExists.googleId &&
		isUserExists.authProvider === AuthProvider.GOOGLE
	) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"User is registered with Google. Please try to login using Google.",
		);
	}

	const otp = crypto.randomInt(100000, 1000000).toString();

	const key = `forgot-password:${isUserExists.email}`;

	const expirationInSeconds = 5 * 60;
	const resetSessionExpirationInSeconds = 15 * 60;
	const otpExpiresAt = new Date(
		Date.now() + expirationInSeconds * 1000,
	).toISOString();

	await redisClient.set(key, otp, {
		expiration: {
			type: "EX",
			value: expirationInSeconds,
		},
	});

	// The OTP expires in 5 minutes but the password reset session
	// stays valid for 15 minutes so the user can still resend a fresh
	// OTP after the current one has expired.
	const sessionKey = `forgot-password-session:${isUserExists.email}`;

	await redisClient.set(sessionKey, "active", {
		expiration: {
			type: "EX",
			value: resetSessionExpirationInSeconds,
		},
	});

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/forgot-password.ejs",
	);

	const templateData = {
		name: isUserExists.name,
		otp,
		expirationInMinutes: expirationInSeconds / 60,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: isUserExists.email,
		subject: "Password Reset OTP - Field Nexus",
		html,
	});

	return { expiresIn: expirationInSeconds, expiresAt: otpExpiresAt, sessionExpiresIn: resetSessionExpirationInSeconds };
};

const resendForgotPasswordOtp = async (payload: IForgotPasswordPayload) => {
	const { email } = payload;
	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (!isUserExists) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	if (isUserExists.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (!isUserExists.emailVerified) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Your email is not verified. Please verify your email.",
		);
	}

	if (isUserExists.isDeleted || isUserExists.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	if (
		isUserExists.googleId &&
		isUserExists.authProvider === AuthProvider.GOOGLE
	) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"User is registered with Google. Please try to login using Google.",
		);
	}

	const key = `forgot-password:${isUserExists.email}`;
	const sessionKey = `forgot-password-session:${isUserExists.email}`;

	const existingSession = await redisClient.get(sessionKey);

	if (!existingSession) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"No active password reset session. Please request a password reset first.",
		);
	}

	const otp = crypto.randomInt(100000, 1000000).toString();

	const expirationInSeconds = 5 * 60;
	const resetSessionExpirationInSeconds = 15 * 60;
	const otpExpiresAt = new Date(
		Date.now() + expirationInSeconds * 1000,
	).toISOString();

	await redisClient.set(key, otp, {
		expiration: {
			type: "EX",
			value: expirationInSeconds,
		},
	});

	// Refresh the password reset session so the user can keep
	// resending a fresh OTP within the session window.
	await redisClient.expire(sessionKey, resetSessionExpirationInSeconds);

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/forgot-password.ejs",
	);

	const templateData = {
		name: isUserExists.name,
		otp,
		expirationInMinutes: expirationInSeconds / 60,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: isUserExists.email,
		subject: "Password Reset OTP - Field Nexus",
		html,
	});

	return { expiresIn: expirationInSeconds, expiresAt: otpExpiresAt, sessionExpiresIn: resetSessionExpirationInSeconds };
};

const resetPassword = async (payload: IResetPasswordPayload) => {
	const { email, otp, newPassword } = payload;
	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (!isUserExists) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	if (isUserExists.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (!isUserExists.emailVerified) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Your email is not verified. Please verify your email.",
		);
	}

	if (isUserExists.isDeleted || isUserExists.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	if (isUserExists.role === Role.ADMIN) {
		throw new AppError(
			httpStatus.FORBIDDEN,
			"Admin password reset is not allowed. Please contact a super admin.",
		);
	}

	if (
		isUserExists.googleId &&
		isUserExists.authProvider === AuthProvider.GOOGLE
	) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"User is registered with Google. Please try to login using Google.",
		);
	}

	const key = `forgot-password:${isUserExists.email}`;

	const redisOtp = await redisClient.get(key);

	if (!redisOtp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP is expired or invalid");
	}

	if (redisOtp !== otp) {
		throw new AppError(httpStatus.BAD_REQUEST, "OTP is not valid");
	}

	const hashedPassword = await bcrypt.hash(
		newPassword,
		Number(config.bcrypt_salt_rounds),
	);

	await prisma.user.update({
		where: {
			email: isUserExists.email,
		},
		data: {
			password: hashedPassword,
			needPasswordChange: false,
		},
	});

	const sessionKey = `forgot-password-session:${isUserExists.email}`;

	await redisClient.del([key, sessionKey]);

	const templatePath = path.join(
		process.cwd(),
		"src/app/templates/reset-password-success.ejs",
	);

	const templateData = {
		name: isUserExists.name,
	};

	const html = await ejs.renderFile(templatePath, templateData);

	await transporter.sendMail({
		from: config.email_sender,
		to: isUserExists.email,
		subject: "Password Reset Successful - Field Nexus",
		html,
	});
};

export const AuthService = {
	registerCustomer,
	verifyCustomerEmail,
	resendRegistrationOtp,
	loginUser,
	getMe,
	refreshToken,
	googleLogin,
	forgotPassword,
	resendForgotPasswordOtp,
	resetPassword,
};
