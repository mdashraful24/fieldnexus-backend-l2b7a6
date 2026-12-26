// import { chatModel, embeddings } from "../lib/llm";
//
// const main = async () => {
// 	const vector = await embeddings.embedQuery(
// 		"AC repair and home appliance service vendor in Dhaka",
// 	);
//
// 	console.log("Embedding Dimension: ", vector.length);
// 	console.log("First 5 numbers: ", vector.slice(0, 5));
//
// 	const reply = await chatModel.invoke("Say hello to Field Nexus.");
//
// 	console.log("Chat reply: ", reply.content);
// };
//
// main().catch((error) => {
// 	console.error("Error in testOpenRouter:", error);
// 	process.exit(1);
// });
