import express from "express";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
import { prismaClient } from "./lib/db.js";

const app = express();
const PORT = process.env.PORT || 8000;

async function startServer() {
  const server = new ApolloServer({
    typeDefs: `
    type Query {
      hello: String,
      say(name: String): String
    }

    type Mutation {
      createUser(firstName: String!, lastName: String!, email: String!, password: String!): Boolean
    }

    `,
    resolvers: {
      Query: {
        hello: () => "Hey there!! I am a graphql server",
        say: (parent, { name }) => `my name is ${name}`,
      },
      Mutation: {
        createUser: async (
          _,
          {
            firstName,
            lastName,
            email,
            password,
          }: {
            firstName: string;
            lastName: string;
            email: string;
            password: string;
          },
        ) => {
          await prismaClient.user.create({
            data: {
              email,
              firstName,
              lastName,
              password,
              salt: "random_salt",
            },
          });
          return true;
        },
      },
    },
  });
  await server.start();

  app.get("/", (req, res) => {
    res.json({ message: "Server is Up and Running" });
  });

  app.use("/graphql", cors(), express.json(), expressMiddleware(server));
}

startServer();

app.listen(PORT, () => {
  console.log(`Server is listening to PORT:${PORT}`);
});
