import { ApolloServer } from "@apollo/server";
import { User } from "./user/index.js";

async function createApolloGraphqlServer() {
  const server = new ApolloServer({
    typeDefs: `
              type Query {
                hello: String
                ${User.queries}
              }
              type Mutation {
              ${User.mutations}
              }
    `,
    resolvers: {
      Query: {
        ...User.resolvers.queries,
      },
      Mutation: {
        ...User.resolvers.mutations,
      },
    },
  });
  await server.start();
  return server;
}
export default createApolloGraphqlServer;
