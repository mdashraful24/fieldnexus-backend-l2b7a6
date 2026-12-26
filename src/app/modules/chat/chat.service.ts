// import { AIMessage, HumanMessage } from "@langchain/core/messages";
// import {
// 	ChatPromptTemplate,
// 	MessagesPlaceholder,
// } from "@langchain/core/prompts";
// import { StringOutputParser } from "@langchain/core/output_parsers";
// import crypto from "node:crypto";
// import httpStatus from "http-status";
// import z from "zod";
// import { VendorStatus } from "../../../generated/prisma/enums";
// import { chatModel, openRouterChatModel } from "../../lib/llm";
// import { prisma } from "../../lib/prisma";
// import { redisClient } from "../../lib/redis";
// import { vectorStore } from "../../lib/vectorStore";
// import { AppError } from "../../utils/AppError";
// import type { IChatResponse, ISendChatMessagePayload } from "./chat.interface";
// import { CHAT_SYSTEM_PROMPT, CONDENSE_QUESTION_PROMPT } from "./chat.prompt";
//
// const TOP_K_RESULTS = 6;
// const MAX_SCORE_GAP = 0.08;
// const MAX_HISTORY_MESSAGE = 10;
// const HISTORY_TTL_SECONDS = 60 * 60;
//
// const chatAnswerSchema = z.object({
// 	answer: z.string().describe("The final answer for the customer."),
// 	vendorIds: z
// 		.array(z.string())
// 		.describe(
// 			"IDs of only the vendors mentioned or recommended in the answer.",
// 		),
// 	categoryIds: z
// 		.array(z.string())
// 		.describe(
// 			"IDs of only the service categories mentioned or recommended in the answer.",
// 		),
// });
//
// type TStoreMessage = { role: "human" | "ai"; content: string };
//
// const historyKey = (sessionId: string) => `chat:session:${sessionId}`;
//
// const getHistory = async (sessionId: string): Promise<TStoreMessage[]> => {
// 	const raw = await redisClient.get(historyKey(sessionId));
// 	return raw ? (JSON.parse(raw) as TStoreMessage[]) : [];
// };
//
// const saveHistory = async (sessionId: string, history: TStoreMessage[]) => {
// 	await redisClient.set(
// 		historyKey(sessionId),
// 		JSON.stringify(history.slice(-MAX_HISTORY_MESSAGE)),
// 		{
// 			expiration: {
// 				type: "EX",
// 				value: HISTORY_TTL_SECONDS,
// 			},
// 		},
// 	);
// };
//
// const toLangChainMessages = (history: TStoreMessage[]) =>
// 	history.map((message) =>
// 		message.role === "human"
// 			? new HumanMessage(message.content)
// 			: new AIMessage(message.content),
// 	);
//
// const condenseQuestionChain = ChatPromptTemplate.fromMessages([
// 	["system", CONDENSE_QUESTION_PROMPT],
// 	new MessagesPlaceholder("history"),
// 	["human", "{question}"],
// ])
// 	.pipe(chatModel)
// 	.pipe(new StringOutputParser());
//
// const answerChain = ChatPromptTemplate.fromMessages([
// 	["system", CHAT_SYSTEM_PROMPT],
// 	new MessagesPlaceholder("history"),
// 	["human", "{question}"],
// ])
// 	.pipe(chatModel)
// 	.pipe(new StringOutputParser());
//
// const structuredAnswerChain = ChatPromptTemplate.fromMessages([
// 	["system", CHAT_SYSTEM_PROMPT],
// 	new MessagesPlaceholder("history"),
// 	["human", "{question}"],
// ])
// 	.pipe(
// 		openRouterChatModel.withStructuredOutput(chatAnswerSchema, {
// 			name: "chat_answer",
// 		}),
// 	)
// 	.withRetry({ stopAfterAttempt: 3 });
//
// type TEntityRef = {
// 	entityType: "vendor" | "serviceCategory";
// 	entityId: string;
// };
//
// const retrieveEntities = async (searchQuery: string): Promise<TEntityRef[]> => {
// 	const results = await vectorStore.similaritySearchWithScore(
// 		searchQuery,
// 		TOP_K_RESULTS,
// 	);
//
// 	if (!results.length) {
// 		return [];
// 	}
//
// 	const bestScore = Math.min(...results.map(([, score]) => score));
//
// 	return results
// 		.filter(([, score]) => score <= bestScore + MAX_SCORE_GAP)
// 		.map(([document]) => ({
// 			entityType: document.metadata.entityType as TEntityRef["entityType"],
// 			entityId: document.metadata.entityId as string,
// 		}));
// };
//
// const getVendorsByIds = async (vendorIds: string[]) => {
// 	if (!vendorIds.length) {
// 		return [];
// 	}
//
// 	const vendors = await prisma.vendor.findMany({
// 		where: {
// 			id: {
// 				in: vendorIds,
// 			},
// 			isDeleted: false,
// 			status: VendorStatus.APPROVED,
// 		},
// 		select: {
// 			id: true,
// 			name: true,
// 			description: true,
// 			serviceAreas: true,
// 			address: true,
// 			rating: true,
// 			members: {
// 				where: {
// 					isDeleted: false,
// 					isActive: true,
// 				},
// 				take: 5,
// 				select: {
// 					technician: {
// 						select: {
// 							name: true,
// 							skills: true,
// 							experienceYears: true,
// 						},
// 					},
// 				},
// 			},
// 		},
// 	});
//
// 	return vendorIds
// 		.map((id) => vendors.find((vendor) => vendor.id === id))
// 		.filter((vendor): vendor is (typeof vendors)[number] => Boolean(vendor));
// };
//
// const getServiceCategoriesByIds = async (categoryIds: string[]) => {
// 	if (!categoryIds.length) {
// 		return [];
// 	}
//
// 	const categories = await prisma.serviceCategory.findMany({
// 		where: {
// 			id: {
// 				in: categoryIds,
// 			},
// 			isDeleted: false,
// 			isActive: true,
// 		},
// 		select: {
// 			id: true,
// 			name: true,
// 			description: true,
// 			basePrice: true,
// 		},
// 	});
//
// 	return categoryIds
// 		.map((id) => categories.find((category) => category.id === id))
// 		.filter((category): category is (typeof categories)[number] =>
// 			Boolean(category),
// 		);
// };
//
// type TChatVendor = Awaited<ReturnType<typeof getVendorsByIds>>[number];
// type TChatServiceCategory = Awaited<
// 	ReturnType<typeof getServiceCategoriesByIds>
// >[number];
//
// const buildVendorContext = (vendors: TChatVendor[]) => {
// 	if (!vendors.length) {
// 		return "No matching vendors found.";
// 	}
//
// 	return vendors
// 		.map((vendor, index) => {
// 			const technicians = vendor.members.length
// 				? vendor.members
// 						.map(
// 							(member) =>
// 								`${member.technician.name} (${member.technician.skills.join(", ") || "General field service"}, ${member.technician.experienceYears} years experience)`,
// 						)
// 						.join(", ")
// 				: "No active technicians listed.";
//
// 			return [
// 				`Vendor ${index + 1}: ${vendor.name}`,
// 				`- Vendor ID: ${vendor.id}`,
// 				`- Description: ${vendor.description ?? "No description available."}`,
// 				`- Service Areas: ${vendor.serviceAreas ?? "Not specified"}`,
// 				`- Rating: ${vendor.rating}/5`,
// 				`- Address: ${vendor.address ?? "Not specified"}`,
// 				`- Active technicians: ${technicians}`,
// 			].join("\n");
// 		})
// 		.join("\n\n");
// };
//
// const buildCategoryContext = (categories: TChatServiceCategory[]) => {
// 	if (!categories.length) {
// 		return "No matching service categories found.";
// 	}
//
// 	return categories
// 		.map((category, index) => {
// 			const fee = category.basePrice
// 				? `Base Price: BDT ${category.basePrice}`
// 				: "Base Price: Not specified";
//
// 			return [
// 				`Service ${index + 1}: ${category.name}`,
// 				`- Category ID: ${category.id}`,
// 				`- Description: ${category.description ?? "No description available."}`,
// 				`- ${fee}`,
// 			].join("\n");
// 		})
// 		.join("\n\n");
// };
//
// const filterVendorsFromAnswer = (vendors: TChatVendor[], answer: string) => {
// 	const normalizedAnswer = answer.toLowerCase();
//
// 	return vendors.filter((vendor) => {
// 		const name = vendor.name.toLowerCase();
// 		const serviceAreas = (vendor.serviceAreas ?? "")
// 			.split(",")
// 			.map((area) => area.trim().toLowerCase())
// 			.filter(Boolean);
//
// 		return (
// 			normalizedAnswer.includes(name) ||
// 			serviceAreas.some((area) => normalizedAnswer.includes(area))
// 		);
// 	});
// };
//
// const filterCategoriesFromAnswer = (
// 	categories: TChatServiceCategory[],
// 	answer: string,
// ) => {
// 	const normalizedAnswer = answer.toLowerCase();
//
// 	return categories.filter((category) =>
// 		normalizedAnswer.includes(category.name.toLowerCase()),
// 	);
// };
//
// const sendMessage = async (
// 	payload: ISendChatMessagePayload,
// ): Promise<IChatResponse> => {
// 	const sessionId = payload.sessionId ?? crypto.randomUUID();
// 	const history = await getHistory(sessionId);
// 	const historyMessages = toLangChainMessages(history);
//
// 	try {
// 		const searchQuery = history.length
// 			? await condenseQuestionChain.invoke({
// 					history: historyMessages,
// 					question: payload.message,
// 				})
// 			: payload.message;
//
// 		const entities = await retrieveEntities(searchQuery);
// 		const vendorIds = entities
// 			.filter((entity) => entity.entityType === "vendor")
// 			.map((entity) => entity.entityId);
// 		const categoryIds = entities
// 			.filter((entity) => entity.entityType === "serviceCategory")
// 			.map((entity) => entity.entityId);
//
// 		const vendors = await getVendorsByIds(vendorIds);
// 		const categories = await getServiceCategoriesByIds(categoryIds);
// 		const vendorContext = buildVendorContext(vendors);
// 		const categoryContext = buildCategoryContext(categories);
//
// 		let answer: string;
// 		let citedVendors: TChatVendor[];
// 		let citedCategories: TChatServiceCategory[];
//
// 		try {
// 			const structuredAnswer = await structuredAnswerChain.invoke({
// 				vendorContext,
// 				categoryContext,
// 				history: historyMessages,
// 				question: payload.message,
// 			});
//
// 			answer = structuredAnswer.answer;
//
// 			const citedVendorIds = new Set(structuredAnswer.vendorIds);
// 			citedVendors = vendors.filter((vendor) => citedVendorIds.has(vendor.id));
//
// 			const citedCategoryIds = new Set(structuredAnswer.categoryIds);
// 			citedCategories = categories.filter((category) =>
// 				citedCategoryIds.has(category.id),
// 			);
// 		} catch (error) {
// 			console.error(
// 				"Chat: structured answer failed, falling back to text answer",
// 				error,
// 			);
//
// 			answer = await answerChain.invoke({
// 				vendorContext,
// 				categoryContext,
// 				history: historyMessages,
// 				question: payload.message,
// 			});
//
// 			citedVendors = filterVendorsFromAnswer(vendors, answer);
// 			citedCategories = filterCategoriesFromAnswer(categories, answer);
// 		}
//
// 		await saveHistory(sessionId, [
// 			...history,
// 			{ role: "human", content: payload.message },
// 			{ role: "ai", content: answer },
// 		]);
//
// 		return {
// 			sessionId,
// 			answer,
// 			vendors: citedVendors.map((vendor) => ({
// 				id: vendor.id,
// 				name: vendor.name,
// 				serviceAreas: vendor.serviceAreas,
// 				rating: vendor.rating,
// 			})),
// 			serviceCategories: citedCategories.map((category) => ({
// 				id: category.id,
// 				name: category.name,
// 				basePrice: category.basePrice?.toString() ?? null,
// 			})),
// 		};
// 	} catch (error) {
// 		console.error("Chat: failed to generate answer", error);
// 		throw new AppError(
// 			httpStatus.INTERNAL_SERVER_ERROR,
// 			"Chat is temporarily unavailable. Please try again later.",
// 		);
// 	}
// };
//
// export const ChatServices = {
// 	sendMessage,
// };
