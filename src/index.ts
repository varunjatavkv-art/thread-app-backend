import express from "express";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
import createApolloGraphqlServer from "./graphql/index.js";
import { config } from "dotenv";
import UserService from "./graphql/user/service.js";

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
    expressMiddleware(await createApolloGraphqlServer(), {
      context: async ({ req }) => {
        // @ts-ignore
        const token = req.headers["token"];
        if (typeof token !== "string") return {};

        try {
          const user = UserService.decodeJWTToken(token);
          return { user };
        } catch (error) {
          return {}; // invalid or expired token: treat as logged out
        }
      },
    }),
  );
}

startServer();

app.listen(PORT, () => {
  console.log(`Server is listening to PORT:${PORT}`);
});
