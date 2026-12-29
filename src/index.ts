import express from "express";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
import createApolloGraphqlServer from "./graphql/index.js";
import { config } from "dotenv";

config();
const app = express();
const PORT = process.env.PORT || 8000;

async function startServer() {
  app.get("/", (req, res) => {
    res.json({ message: "Server is Up and Running" });
  });
  app.use(
    "/graphql",
    cors(),
    express.json(),
    expressMiddleware(await createApolloGraphqlServer()),
  );
}

startServer();

app.listen(PORT, () => {
  console.log(`Server is listening to PORT:${PORT}`);
});
