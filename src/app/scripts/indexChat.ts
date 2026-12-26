// import { prisma } from "../lib/prisma";
// import { vectorStore } from "../lib/vectorStore";
// import { reIndexAllForChat } from "../modules/chat/chat.indexer";
//
// const main = async () => {
// 	try {
// 		const count = await reIndexAllForChat();
// 		console.log(
// 			`Indexed ${count} approved vendors and active service categories.`,
// 		);
// 	} catch (error) {
// 		console.error("Indexing failed: ", error);
// 	} finally {
// 		vectorStore.end();
// 		await prisma.$disconnect();
// 	}
// };
//
// main();
