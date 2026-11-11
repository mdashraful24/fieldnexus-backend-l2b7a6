import bcrypt from "bcryptjs";
import httpStatus from "http-status";
import { Role } from "../../generated/prisma/enums";
import config from "../config";
import { prisma } from "../lib/prisma";
import { AppError } from "./AppError";
import logger from "../logger";

export const seedSuperAdmin = async () => {
	try {
		const isSuperAdminExist = await prisma.user.findFirst({
			where: {
				role: Role.SUPER_ADMIN,
			},
		});

		if (isSuperAdminExist) {
			logger.info("Super Admin Already Exists!");
			return;
		}

		const name = config.super_admin_name;
		const email = config.super_admin_email;
		const password = config.super_admin_password;

		if (!name || !email || !password) {
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Super Admin Credentials are not provided in the environment variables.",
			);
		}

		const hashedPassword = await bcrypt.hash(
			password,
			Number(config.bcrypt_salt_rounds),
		);

		const superAdmin = await prisma.user.create({
			data: {
				name,
				email,
				password: hashedPassword,
				role: Role.SUPER_ADMIN,
				needPasswordChange: false,
				emailVerified: true,
			},
		});

		logger.info("Super Admin Created : ", superAdmin);
	} catch (error) {
		console.error("Error Seeding Super Admin : ", error);

		await prisma.user.delete({
			where: {
				email: config.super_admin_email,
			},
		});
	}
};

export const seedAdmin = async () => {
	try {
		const isAdminExist = await prisma.user.findFirst({
			where: {
				role: Role.ADMIN,
			},
		});

		if (isAdminExist) {
			logger.info("Admin Already Exists!");
			return;
		}

		const name = config.field_nexus_admin_name;
		const email = config.field_nexus_admin_email;
		const password = config.field_nexus_admin_password;

		if (!name || !email || !password) {
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Admin Credentials are not provided in the environment variables.",
			);
		}

		const hashedPassword = await bcrypt.hash(
			password,
			Number(config.bcrypt_salt_rounds),
		);

		const admin = await prisma.user.create({
			data: {
				name,
				email,
				password: hashedPassword,
				role: Role.ADMIN,
				needPasswordChange: false,
				emailVerified: true,
				admin: {
					create: {
						name,
						email,
						contactNumber: "123-456-7890",
					},
				},
			},
		});
		logger.info("Admin Created : ", admin);
	} catch (error) {
		console.error("Error Seeding Admin : ", error);

		await prisma.user.delete({
			where: {
				email: config.field_nexus_admin_email,
			},
		});
	}
};

export const seedTesterTechnician = async () => {
	try {
		const isTesterTechnicianExist = await prisma.user.findUnique({
			where: {
				email: config.tester_technician_email,
			},
		});

		if (isTesterTechnicianExist) {
			logger.info("Tester Technician Already Exists!");
			return;
		}

		const name = config.tester_technician_name;
		const email = config.tester_technician_email;
		const password = config.tester_technician_password;

		if (!name || !email || !password) {
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Tester Technician Credentials are not provided in the environment variables.",
			);
		}

		const hashedPassword = await bcrypt.hash(
			password,
			Number(config.bcrypt_salt_rounds),
		);

		const testerTechnician = await prisma.user.create({
			data: {
				name,
				email,
				password: hashedPassword,
				role: Role.TECHNICIAN,
				needPasswordChange: false,
				emailVerified: true,
				technician: {
					create: {
						email,
						name,
						address: "123 Main St, City, Country",
						contactNumber: "123-456-7890",
						qualifications: "HSC",
						experienceYears: 5,
						skills: ["Plumbing", "Electrical"],
					},
				},
			},
		});
		logger.info("Tester Technician Created : ", testerTechnician);
	} catch (error) {
		console.error("Error Seeding Tester Technician : ", error);

		await prisma.user.delete({
			where: {
				email: config.tester_technician_email,
			},
		});
	}
};

export const seedTesterVendor = async () => {
	try {
		const existingVendor = await prisma.vendor.findFirst({
			where: { name: config.tester_vendor_name, isDeleted: false },
		});

		if (existingVendor) {
			logger.info("Tester Vendor Already Exists!");
			return;
		}

		const technician = await prisma.technician.findUnique({
			where: { email: config.tester_technician_email },
		});

		if (!technician) {
			logger.info("Tester Technician not found, skipping vendor seed.");
			return;
		}

		const vendor = await prisma.vendor.create({
			data: {
				name: config.tester_vendor_name,
				email: config.tester_technician_email,
				contactNumber: technician.contactNumber,
				description: "Test vendor for development and testing purposes.",
				address: "123 Main St, City, Country",
				serviceAreas: "Dhaka, Gazipur, Narayanganj",
				members: {
					create: {
						technicianId: technician.id,
					},
				},
			},
			include: {
				members: true,
			},
		});

		logger.info("Tester Vendor Created : ", vendor);
	} catch (error) {
		console.error("Error Seeding Tester Vendor : ", error);
	}
};
