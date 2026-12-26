import cron from "node-cron";
// import { reIndexAllForChat } from "../modules/chat/chat.indexer";
import { prisma } from "./prisma";
import logger from "../logger";

export const deleteUnverifiedAccounts = async () => {
	cron.schedule("*/30 * * * *", async () => {
		try {
			const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago

			const deletedAccounts = await prisma.user.deleteMany({
				where: {
					emailVerified: false,
					createdAt: { lt: oneHourAgo },
				},
			});

			if (deletedAccounts.count > 0) {
				logger.info(
					`Cron Job: Deleted ${deletedAccounts.count} unverified account(s) who registered more than an hour ago.`,
				);
			}
		} catch (error) {
			console.error(
				"Cron Job: Error while deleting unverified accounts:",
				error,
			);
		}

		logger.info("Account delete cron schedule (every 10 minutes)");
	});
};

// export const reindexChatEmbeddings = async () => {
// cron.schedule("*/30 * * * *", async () => {
// try {
// const count = await reIndexAllForChat();
// logger.info(
// `Cron: re-index ${count} vendors and service categories for the chatbot`,
// );
// } catch (error) {
// console.error(
// "Cron Job: failed to re-index vendors and service categories for the chatbot",
// error,
// );
// }
// });
// };
