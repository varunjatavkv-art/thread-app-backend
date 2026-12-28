import express from "express";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
const app = express();
const PORT = process.env.PORT || 8000;
async function startServer() {
    const server = new ApolloServer({
        typeDefs: `
    type Query {
      hello: String,
      say(name: String): String
    }

    `,
        resolvers: {
            Query: {
                hello: () => "Hey there!! I am a graphql server",
                say: (parent, { name }) => `my name is ${name}`,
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
