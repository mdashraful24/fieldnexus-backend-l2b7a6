import app from "./app";
import config from "./app/config";
import {
	deleteUnverifiedAccounts,
	// reindexChatEmbeddings,
} from "./app/lib/cron";
import { transporter } from "./app/lib/nodemailer";
import { prisma } from "./app/lib/prisma";
import { redisClient } from "./app/lib/redis";
import logger from "./app/logger";
import {
	seedAdmin,
	seedSuperAdmin,
	seedTesterTechnician,
	seedTesterVendor,
} from "./app/utils/seed";

async function main() {
	try {
		await prisma.$connect();
		logger.info("Connected to the database successfully.");

		await redisClient.connect();
		logger.info("Redis Connected Successfully.");

		await transporter.verify();
		logger.info("Nodemailer Connected Successfully.");

		await seedSuperAdmin();
		await seedAdmin();
		await seedTesterTechnician();
		await seedTesterVendor();

		await deleteUnverifiedAccounts();
		// await reindexChatEmbeddings();

		app.listen(config.port, () => {
			logger.info(`Example app listening on http://localhost:${config.port}`);
		});
	} catch (err) {
		console.log(err);
	}
}

main();
