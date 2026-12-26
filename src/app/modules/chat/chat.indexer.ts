// import { Document } from "@langchain/core/documents";
// import { VendorStatus } from "../../../generated/prisma/enums";
// import { prisma } from "../../lib/prisma";
// import { vectorStore } from "../../lib/vectorStore";
//
// const INDEX_BATCH_SIZE = 20;
//
// const vendorRowId = (vendorId: string) => `vendor:${vendorId}`;
// const categoryRowId = (categoryId: string) => `category:${categoryId}`;
//
// const indexableVendorSelect = {
// 	id: true,
// 	name: true,
// 	description: true,
// 	serviceAreas: true,
// 	address: true,
// 	members: {
// 		where: {
// 			isDeleted: false,
// 			isActive: true,
// 		},
// 		select: {
// 			technician: {
// 				select: {
// 					name: true,
// 					skills: true,
// 					experienceYears: true,
// 				},
// 			},
// 		},
// 	},
// } as const;
//
// const indexableCategorySelect = {
// 	id: true,
// 	name: true,
// 	description: true,
// } as const;
//
// type TIndexableVendor = {
// 	id: string;
// 	name: string;
// 	description: string | null;
// 	serviceAreas: string | null;
// 	address: string | null;
// 	members: {
// 		technician: {
// 			name: string;
// 			skills: string[];
// 			experienceYears: number;
// 		};
// 	}[];
// };
//
// type TIndexableServiceCategory = {
// 	id: string;
// 	name: string;
// 	description: string | null;
// };
//
// export const buildVendorDocument = (vendor: TIndexableVendor) =>
// 	new Document({
// 		pageContent: [
// 			`Vendor Name: ${vendor.name}`,
// 			`Description: ${vendor.description ?? "No description available."}`,
// 			`Service Areas: ${vendor.serviceAreas ?? "Not specified"}`,
// 			`Address: ${vendor.address ?? "Not specified"}`,
// 			`Active Technicians: ${
// 				vendor.members.length
// 					? vendor.members
// 							.map(
// 								(member) =>
// 									`${member.technician.name} (${member.technician.skills.join(", ") || "General field service"}, ${member.technician.experienceYears} years experience)`,
// 							)
// 							.join("; ")
// 					: "No active technicians listed."
// 			}`,
// 		].join("\n"),
// 		metadata: {
// 			entityType: "vendor",
// 			entityId: vendor.id,
// 		},
// 	});
//
// export const buildServiceCategoryDocument = (
// 	category: TIndexableServiceCategory,
// ) =>
// 	new Document({
// 		pageContent: [
// 			`Service Name: ${category.name}`,
// 			`Description: ${category.description ?? "No description available."}`,
// 		].join("\n"),
// 		metadata: {
// 			entityType: "serviceCategory",
// 			entityId: category.id,
// 		},
// 	});
//
// export const upsertVendorEmbedding = async (vendorId: string) => {
// 	const vendor = await prisma.vendor.findUnique({
// 		where: { id: vendorId },
// 		select: {
// 			...indexableVendorSelect,
// 			isDeleted: true,
// 			status: true,
// 		},
// 	});
//
// 	await vectorStore.delete({
// 		ids: [vendorRowId(vendorId)],
// 	});
//
// 	if (!vendor || vendor.isDeleted || vendor.status !== VendorStatus.APPROVED) {
// 		return;
// 	}
//
// 	await vectorStore.addDocuments(
// 		[buildVendorDocument(vendor as unknown as TIndexableVendor)],
// 		{
// 			ids: [vendorRowId(vendor.id)],
// 		},
// 	);
// };
//
// export const upsertServiceCategoryEmbedding = async (categoryId: string) => {
// 	const category = await prisma.serviceCategory.findUnique({
// 		where: { id: categoryId },
// 		select: {
// 			...indexableCategorySelect,
// 			isDeleted: true,
// 			isActive: true,
// 		},
// 	});
//
// 	await vectorStore.delete({
// 		ids: [categoryRowId(categoryId)],
// 	});
//
// 	if (!category || category.isDeleted || !category.isActive) {
// 		return;
// 	}
//
// 	await vectorStore.addDocuments(
// 		[
// 			buildServiceCategoryDocument(
// 				category as unknown as TIndexableServiceCategory,
// 			),
// 		],
// 		{
// 			ids: [categoryRowId(category.id)],
// 		},
// 	);
// };
//
// export const reIndexAllForChat = async () => {
// 	const vendors = await prisma.vendor.findMany({
// 		where: {
// 			isDeleted: false,
// 			status: VendorStatus.APPROVED,
// 		},
// 		select: {
// 			...indexableVendorSelect,
// 		},
// 	});
//
// 	const categories = await prisma.serviceCategory.findMany({
// 		where: {
// 			isDeleted: false,
// 			isActive: true,
// 		},
// 		select: {
// 			...indexableCategorySelect,
// 		},
// 	});
//
// 	const keepRowIds = [
// 		...vendors.map((vendor) => vendorRowId(vendor.id)),
// 		...categories.map((category) => categoryRowId(category.id)),
// 	];
//
// 	await prisma.assistantEmbedding.deleteMany({
// 		where: {
// 			id: {
// 				notIn: keepRowIds,
// 			},
// 		},
// 	});
//
// 	for (let i = 0; i < vendors.length; i += INDEX_BATCH_SIZE) {
// 		const batch = vendors.slice(i, i + INDEX_BATCH_SIZE);
// 		const ids = batch.map((vendor) => vendorRowId(vendor.id));
//
// 		await vectorStore.delete({ ids });
// 		await vectorStore.addDocuments(
// 			batch.map((vendor) =>
// 				buildVendorDocument(vendor as unknown as TIndexableVendor),
// 			),
// 			{ ids },
// 		);
// 	}
//
// 	for (let i = 0; i < categories.length; i += INDEX_BATCH_SIZE) {
// 		const batch = categories.slice(i, i + INDEX_BATCH_SIZE);
// 		const ids = batch.map((category) => categoryRowId(category.id));
//
// 		await vectorStore.delete({ ids });
// 		await vectorStore.addDocuments(
// 			batch.map((category) =>
// 				buildServiceCategoryDocument(
// 					category as unknown as TIndexableServiceCategory,
// 				),
// 			),
// 			{ ids },
// 		);
// 	}
//
// 	return vendors.length + categories.length;
// };
