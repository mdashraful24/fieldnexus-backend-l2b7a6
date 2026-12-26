import httpStatus from "http-status";
import type { VendorWhereInput } from "../../../generated/prisma/models";
import type { IQuery } from "../../interfaces";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
// import { upsertVendorEmbedding } from "../chat/chat.indexer";
import type {
	IAddVendorMemberPayload,
	IChangeVendorStatusPayload,
	ICreateVendorPayload,
	IUpdateVendorPayload,
} from "./vendor.interface";

const createVendor = async (payload: ICreateVendorPayload) => {
	const existingVendor = await prisma.vendor.findUnique({
		where: { email: payload.email },
	});

	if (existingVendor) {
		throw new AppError(
			httpStatus.CONFLICT,
			"Vendor with this email already exists",
		);
	}

	const vendor = await prisma.vendor.create({
		data: {
			name: payload.name,
			email: payload.email,
			contactNumber: payload.contactNumber,
			description: payload.description,
			address: payload.address,
			serviceAreas: payload.serviceAreas,
		},
	});

	// upsertVendorEmbedding(vendor.id).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return vendor;
};

const getAllVendors = async (query: IQuery) => {
	const limit = query.limit ? Number(query.limit) : 10;
	const page = query.page ? Number(query.page) : 1;
	const skip = (page - 1) * limit;
	const sortBy = query.sortBy ? query.sortBy : "createdAt";
	const sortOrder = query.sortOrder ? query.sortOrder : "desc";

	const andConditions: VendorWhereInput[] = [];

	// Add search term condition if provided
	if (query.searchTerm) {
		andConditions.push({
			OR: [
				{
					name: {
						contains: query.searchTerm,
						mode: "insensitive",
					},
				},
				{
					email: {
						contains: query.searchTerm,
						mode: "insensitive",
					},
				},
			],
		});
	}

	// Add any other filter conditions based on the query parameters
	if (query.email) {
		andConditions.push({
			email: { equals: query.email, mode: "insensitive" },
		});
	}

	if (query.status) {
		const validStatuses = ["PENDING", "APPROVED", "SUSPENDED"];

		if (validStatuses.includes(query.status)) {
			andConditions.push({
				status: {
					equals: query.status as "PENDING" | "APPROVED" | "SUSPENDED",
				},
			});
		}
	}

	if (query.includeDeleted !== "true") {
		andConditions.push({ isDeleted: false });
	}

	const whereCondition: VendorWhereInput = {
		AND: andConditions,
	};

	const allVendors = await prisma.vendor.findMany({
		where: whereCondition,

		// dynamic pagination and sorting
		take: limit,
		skip: skip,

		// PENDING vendors first (enum order: PENDING, APPROVED, SUSPENDED),
		// then the requested sort (default: newest first)
		orderBy: [{ status: "asc" }, { [sortBy]: sortOrder }],
	});

	const totalVendorCount = await prisma.vendor.count({
		where: {
			AND: andConditions,
		},
	});

	return {
		data: allVendors,
		meta: {
			page: page,
			limit: limit,
			total: totalVendorCount,
			totalPages: Math.ceil(totalVendorCount / limit),
		},
	};
};

const getVendorById = async (vendorId: string) => {
	const vendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
		include: {
			members: {
				where: { isDeleted: false, isActive: true },
				include: {
					technician: {
						select: {
							id: true,
							name: true,
							email: true,
							contactNumber: true,
							qualifications: true,
							experienceYears: true,
							skills: true,
						},
					},
				},
			},
			_count: {
				select: { members: true },
			},
		},
	});

	if (!vendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	return vendor;
};

const updateVendor = async (
	vendorId: string,
	payload: IUpdateVendorPayload,
) => {
	const existingVendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!existingVendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	if (payload.email && payload.email !== existingVendor.email) {
		const duplicateEmail = await prisma.vendor.findUnique({
			where: { email: payload.email },
		});

		if (duplicateEmail) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Another vendor with this email already exists",
			);
		}
	}

	const updatedVendor = await prisma.vendor.update({
		where: { id: vendorId },
		data: {
			...(payload.name !== undefined && { name: payload.name }),
			...(payload.email !== undefined && { email: payload.email }),
			...(payload.contactNumber !== undefined && {
				contactNumber: payload.contactNumber,
			}),
			...(payload.description !== undefined && {
				description: payload.description,
			}),
			...(payload.address !== undefined && { address: payload.address }),
			...(payload.serviceAreas !== undefined && {
				serviceAreas: payload.serviceAreas,
			}),
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return updatedVendor;
};

const deleteVendor = async (vendorId: string) => {
	const existingVendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!existingVendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	await prisma.vendor.update({
		where: { id: vendorId },
		data: {
			isDeleted: true,
			deletedAt: new Date(),
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return null;
};

const restoreVendor = async (vendorId: string) => {
	const existingVendor = await prisma.vendor.findUnique({
		where: { id: vendorId },
	});

	if (!existingVendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	if (!existingVendor.isDeleted) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Vendor is not deleted, nothing to restore",
		);
	}

	const restoredVendor = await prisma.vendor.update({
		where: { id: vendorId },
		data: {
			isDeleted: false,
			deletedAt: null,
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return restoredVendor;
};

const changeVendorStatus = async (
	vendorId: string,
	payload: IChangeVendorStatusPayload,
) => {
	const existingVendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!existingVendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	if (existingVendor.status === payload.status) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			payload.status === "APPROVED"
				? "Vendor is already approved"
				: "Vendor is already suspended",
		);
	}

	const updatedVendor = await prisma.vendor.update({
		where: { id: vendorId },
		data: { status: payload.status },
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return updatedVendor;
};

const addMember = async (
	vendorId: string,
	payload: IAddVendorMemberPayload,
) => {
	const vendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!vendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	const technician = await prisma.technician.findUnique({
		where: { id: payload.technicianId, isDeleted: false },
	});

	if (!technician) {
		throw new AppError(httpStatus.NOT_FOUND, "Technician not found");
	}

	const existingMember = await prisma.vendorMember.findUnique({
		where: {
			vendorId_technicianId: {
				vendorId,
				technicianId: payload.technicianId,
			},
		},
	});

	if (existingMember) {
		if (existingMember.isDeleted) {
			const restored = await prisma.vendorMember.update({
				where: { id: existingMember.id },
				data: { isDeleted: false, deletedAt: null, isActive: true },
				include: {
					technician: {
						select: {
							id: true,
							name: true,
							email: true,
							contactNumber: true,
						},
					},
				},
			});

			// upsertVendorEmbedding(vendorId).catch((error) =>
			// console.error("Chat: failed to index vendor", error),
			// );

			return restored;
		}

		if (existingMember.isActive) {
			throw new AppError(
				httpStatus.CONFLICT,
				"Technician is already an active member of this vendor",
			);
		}

		const reactivated = await prisma.vendorMember.update({
			where: { id: existingMember.id },
			data: { isActive: true },
			include: {
				technician: {
					select: {
						id: true,
						name: true,
						email: true,
						contactNumber: true,
					},
				},
			},
		});

		// upsertVendorEmbedding(vendorId).catch((error) =>
		// console.error("Chat: failed to index vendor", error),
		// );

		return reactivated;
	}

	const member = await prisma.vendorMember.create({
		data: {
			vendorId,
			technicianId: payload.technicianId,
		},
		include: {
			technician: {
				select: {
					id: true,
					name: true,
					email: true,
					contactNumber: true,
				},
			},
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return member;
};

const getMembers = async (vendorId: string) => {
	const vendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!vendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	const members = await prisma.vendorMember.findMany({
		where: {
			vendorId,
			isDeleted: false,
		},
		include: {
			technician: {
				select: {
					id: true,
					name: true,
					email: true,
					contactNumber: true,
					qualifications: true,
					experienceYears: true,
					skills: true,
				},
			},
		},
		orderBy: { createdAt: "desc" },
	});

	return members;
};

const removeMember = async (vendorId: string, technicianId: string) => {
	const vendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!vendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	const member = await prisma.vendorMember.findUnique({
		where: {
			vendorId_technicianId: {
				vendorId,
				technicianId,
			},
		},
	});

	if (!member || member.isDeleted) {
		throw new AppError(
			httpStatus.NOT_FOUND,
			"Technician is not a member of this vendor",
		);
	}

	await prisma.vendorMember.update({
		where: { id: member.id },
		data: {
			isDeleted: true,
			deletedAt: new Date(),
			isActive: false,
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return null;
};

const restoreMember = async (vendorId: string, technicianId: string) => {
	const vendor = await prisma.vendor.findUnique({
		where: { id: vendorId, isDeleted: false },
	});

	if (!vendor) {
		throw new AppError(httpStatus.NOT_FOUND, "Vendor not found");
	}

	const member = await prisma.vendorMember.findUnique({
		where: {
			vendorId_technicianId: {
				vendorId,
				technicianId,
			},
		},
	});

	if (!member) {
		throw new AppError(
			httpStatus.NOT_FOUND,
			"Technician is not a member of this vendor",
		);
	}

	if (!member.isDeleted) {
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Vendor member is not deleted, nothing to restore",
		);
	}

	const restoredMember = await prisma.vendorMember.update({
		where: { id: member.id },
		data: {
			isDeleted: false,
			deletedAt: null,
			isActive: true,
		},
	});

	// upsertVendorEmbedding(vendorId).catch((error) =>
	// console.error("Chat: failed to index vendor", error),
	// );

	return restoredMember;
};

export const VendorService = {
	createVendor,
	getAllVendors,
	getVendorById,
	updateVendor,
	deleteVendor,
	restoreVendor,
	changeVendorStatus,
	addMember,
	getMembers,
	removeMember,
	restoreMember,
};
