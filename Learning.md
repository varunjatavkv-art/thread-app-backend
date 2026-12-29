# Learning guide: thread-app-backend

This guide explains the ideas behind the project and how the code uses each one.

## Contents

1. [The big picture](#1-the-big-picture)
2. [Node.js, TypeScript and the config files](#2-nodejs-typescript-and-the-config-files)
3. [Express](#3-express)
4. [GraphQL](#4-graphql)
5. [Apollo Server](#5-apollo-server)
6. [Code structure](#6-code-structure)
7. [Authentication and authorization](#7-authentication-and-authorization)
8. [Prisma](#8-prisma)
9. [Docker](#9-docker)
10. [docker-compose.yml line by line](#10-docker-composeyml-line-by-line)
11. [Following one request end to end](#11-following-one-request-end-to-end)
12. [Common errors](#12-common-errors)
13. [What to improve next](#13-what-to-improve-next)
14. [Glossary](#14-glossary)

---

## 1. The big picture

A **backend** is a program that receives requests, applies rules, reads or writes data, and sends back responses. This one has these layers:

```
Client (Apollo Sandbox, web app, mobile app)
        │  HTTP request
        ▼
Express            web server: receives the request
        ▼
Apollo Server      understands GraphQL
        ▼
Resolvers          decide what to do for each field
        ▼
UserService        business logic: hashing, tokens, user lookup
        ▼
Prisma Client      turns TypeScript calls into SQL
        ▼
PostgreSQL         stores the data (runs inside Docker)
```

Each layer only talks to the one next to it. This is called **separation of concerns**: you can change how passwords are hashed without touching the GraphQL schema.

---

## 2. Node.js, TypeScript and the config files

**Node.js** runs JavaScript outside the browser.

**TypeScript** is JavaScript with types. Node runs the JavaScript that the TypeScript compiler (`tsc`) produces:

```
src/*.ts  ──tsc──▶  build/*.js  ──node──▶  running server
```

### package.json

| Entry                   | Meaning                                                            |
| ----------------------- | ------------------------------------------------------------------ |
| `"type": "module"`      | Use ES modules (`import` / `export`) instead of `require`          |
| `scripts.dev`           | `tsc-watch` recompiles on change, then runs `npm start` on success |
| `scripts.start`         | Runs `node build/index.js`                                         |
| `dependencies`          | Packages needed while the app runs                                 |
| `devDependencies`       | Packages needed only during development (compiler, types, CLI)     |

The `^` in `"^5.22.0"` means "this version or a newer one with the same major number". `package-lock.json` records the exact versions installed, so everyone gets the same ones.

### Packages used

| Package                    | Job                                                  |
| -------------------------- | ---------------------------------------------------- |
| `express`                  | Web server                                           |
| `@apollo/server`           | GraphQL server                                       |
| `@as-integrations/express5`| Connects Apollo Server to Express 5                  |
| `graphql`                  | The core GraphQL library Apollo is built on          |
| `cors`                     | Lets browsers on other origins call the API          |
| `dotenv`                   | Loads `.env` into `process.env`                      |
| `jsonwebtoken`             | Creates and verifies JWTs                            |
| `prisma`, `@prisma/client` | Database toolkit and the generated query client      |
| `tsc-watch`                | Recompile and restart during development             |
| `@types/*`                 | Type definitions for libraries written in JavaScript |

`ts-node` is also installed, but no script uses it.

### tsconfig.json

| Option                        | Meaning                                                      |
| ----------------------------- | ------------------------------------------------------------ |
| `rootDir` / `outDir`          | Read from `src`, write to `build`                            |
| `module: "nodenext"`          | Follow Node's module rules                                   |
| `strict: true`                | Turn on the strict type checks                               |
| `noUncheckedIndexedAccess`    | `array[0]` may be `undefined`, and you must handle it        |
| `exactOptionalPropertyTypes`  | "Property missing" and "property set to `undefined`" differ  |
| `verbatimModuleSyntax`        | Type-only imports must be marked with `type`                 |

Two things in the code follow from these settings:

- Imports end in `.js` (`from "./service.js"`) although the file is `service.ts`. Node runs the compiled `.js` file, and TypeScript does not rewrite the path.
- `lastName: lastName ?? null` in `service.ts` converts a missing last name into `null`, because `exactOptionalPropertyTypes` does not allow passing `undefined` there.

### .env and .gitignore

`.env` holds settings that differ between machines or must stay secret, such as `DATABASE_URL` and `PORT`. `.gitignore` keeps it, `node_modules/` and `build/` out of Git.

---

## 3. Express

Express is a small web framework. [src/index.ts](src/index.ts) does the following:

```ts
config();                          // load .env
const app = express();             // create the app
const PORT = process.env.PORT || 8000;
```

- `app.get("/", ...)` answers `GET /` with a JSON health message.
- `app.use("/graphql", ...)` sends everything on `/graphql` through a chain of **middleware**.
- `app.listen(PORT, ...)` starts accepting connections.

**Middleware** is a function that runs on a request before the final handler. The chain here is:

1. `cors()` adds headers so browsers allow cross-origin calls.
2. `express.json()` parses the JSON body into `req.body`.
3. `expressMiddleware(apolloServer, { context })` hands the request to GraphQL.

`startServer()` is `async` because Apollo Server must finish `server.start()` before it can handle requests. It is not awaited, so for a brief moment after startup `/graphql` may not be registered yet.

---

## 4. GraphQL

### What it is

GraphQL is a query language for APIs. The server publishes a **schema** describing what exists, and the client asks for exactly the fields it wants.

### GraphQL compared with REST

|                     | REST                                  | GraphQL                        |
| ------------------- | ------------------------------------- | ------------------------------ |
| Endpoints           | Many (`/users`, `/users/1/posts`)     | One (`/graphql`)               |
| Response shape      | Fixed by the server                   | Chosen by the client           |
| Over-fetching       | Common                                | Avoided                        |
| Multiple resources  | Often several requests                | One request                    |
| Contract            | Optional (for example OpenAPI)        | Built-in typed schema          |

For example, this query:

```graphql
query {
  getCurrentLoggedInUer {
    firstName
  }
}
```

returns only what was asked for:

```json
{ "data": { "getCurrentLoggedInUer": { "firstName": "Asha" } } }
```

### Schema Definition Language (SDL)

The schema is written in SDL. The `User` type from [typedef.ts](src/graphql/user/typedef.ts):

```graphql
type User {
  id: ID!
  firstName: String!
  lastName: String
  email: String!
  profileImageURL: String!
}
```

- `ID`, `String`, `Int`, `Float` and `Boolean` are the built-in **scalar** types.
- `!` means **non-null**: the server promises a value. `lastName` has no `!`, so it may be `null`.
- `password` and `salt` exist in the database but are **not** in this type, so no client can request them. The schema decides what is public.

If a resolver returns `null` for a `!` field, GraphQL returns an error. This happens today with `profileImageURL`: the database column is optional and `createUser` never sets it, so requesting that field fails with `Cannot return null for non-nullable field User.profileImageURL`.

### Query and Mutation

GraphQL has three operation types:

| Type           | Purpose                  | In this project                          |
| -------------- | ------------------------ | ---------------------------------------- |
| `Query`        | Read data                | `getUserToken`, `getCurrentLoggedInUer`  |
| `Mutation`     | Change data              | `createUser`                             |
| `Subscription` | Receive live updates     | Not used                                 |

The signatures:

```graphql
type Query {
  getUserToken(email: String!, password: String!): String
  getCurrentLoggedInUer: User
}

type Mutation {
  createUser(firstName: String!, lastName: String, email: String!, password: String!): String
}
```

Read `createUser(...): String` as "takes these arguments and returns a string" (here, the new user's ID). GraphQL checks argument names and types before your code runs, so a request without `email` is rejected automatically.

### Resolvers

The schema says **what** can be asked. A **resolver** is the function that says **how** to answer it. A resolver receives:

```ts
(parent, args, context, info) => { ... }
```

| Argument  | Contains                                              | Used here                                  |
| --------- | ----------------------------------------------------- | ------------------------------------------ |
| `parent`  | Result of the parent resolver                         | Ignored (written as `_`)                   |
| `args`    | Arguments from the query                              | `payload` in `getUserToken`, `createUser`  |
| `context` | Data shared by all resolvers for one request          | `context.user` in `getCurrentLoggedInUer`  |
| `info`    | Details about the query itself                        | Not used                                   |

There are no resolvers for `User.firstName` and the other fields. GraphQL's **default resolver** reads the property with the same name from the returned object.

### Variables

Clients normally send values as variables instead of writing them into the query text:

```graphql
query Login($email: String!, $password: String!) {
  getUserToken(email: $email, password: $password)
}
```

```json
{ "email": "asha@example.com", "password": "secret123" }
```

### Responses and errors

A GraphQL response has `data`, `errors`, or both. Errors thrown in a resolver, such as `throw new Error("Incorrect Password")`, appear in `errors`, usually with HTTP status 200. Clients must check `errors` and not rely on the status code.

### `#graphql`

The strings begin with `#graphql`. To GraphQL it is just a comment. Editor extensions use it to highlight the string as GraphQL.

---

## 5. Apollo Server

Apollo Server is the library that runs the GraphQL schema. It parses each query, validates it against the schema, calls the resolvers and builds the response.

It needs two things, assembled in [src/graphql/index.ts](src/graphql/index.ts):

- **`typeDefs`**: the schema, built by joining the user module's strings.
- **`resolvers`**: an object whose keys match the schema.

```ts
resolvers: {
  Query:    { ...User.resolvers.queries },
  Mutation: { ...User.resolvers.mutations },
}
```

The names must match exactly: the schema field `createUser` is answered by the resolver `Mutation.createUser`.

Open `http://localhost:8000/graphql` in a browser during development to use **Apollo Sandbox**, where you can write queries and set headers.

### Context

The `context` function in `src/index.ts` runs once for **every request**. Its return value is passed to every resolver as the third argument. This is where the app finds out who is calling (see section 7).

---

## 6. Code structure

```
src/
├── index.ts            1. starts Express, builds the context
├── lib/
│   └── db.ts           shared Prisma client
└── graphql/
    ├── index.ts        2. builds Apollo Server from all modules
    └── user/           everything about users
        ├── index.ts        exports the module as one object
        ├── typedef.ts      GraphQL types
        ├── queries.ts      query signatures
        ├── mutations.ts    mutation signatures
        ├── resolvers.ts    3. reads arguments and context, calls the service
        └── service.ts      4. business logic and database calls
```

### Why it is split this way

This is a **modular, feature-based** structure. All user code sits in one folder. To add posts, you would create `graphql/post/` with the same files and add it to `graphql/index.ts`.

| Layer    | Responsibility                           | Should not                  |
| -------- | ---------------------------------------- | --------------------------- |
| Schema   | Describe the API                         | Contain logic               |
| Resolver | Translate a GraphQL request into a call  | Hash passwords or query SQL |
| Service  | Apply business rules, access data        | Know about HTTP or GraphQL  |

### db.ts

```ts
export const prismaClient = new PrismaClient();
```

A module is evaluated only once, so every file that imports this gets the same client, and the same pool of database connections.

### service.ts

`UserService` uses only `static` methods, so you call `UserService.createUser(...)` without `new`.

| Method            | Visibility | Does                                           |
| ----------------- | ---------- | ---------------------------------------------- |
| `generateHash`    | private    | Hashes a password with a salt                  |
| `createUser`      | public     | Creates a salt and hash, saves the user        |
| `getUserByEmail`  | private    | Finds a user by email                          |
| `getUserToken`    | public     | Checks the password and signs a JWT            |
| `decodeJWTToken`  | public     | Verifies a JWT and returns its contents        |
| `getUserbyId`     | public     | Finds a user by ID                             |

`CreateUserPayload` and `GetUserTokenPayload` are TypeScript **interfaces**. They describe the shape of an object at compile time and do not exist at runtime.

---

## 7. Authentication and authorization

### The difference

| | Authentication                | Authorization                        |
|-| ----------------------------- | ------------------------------------ |
| Question | **Who are you?**     | **What are you allowed to do?**      |
| Example  | Logging in           | Only the author can delete a post    |
| Happens  | First                | After authentication                 |
| HTTP code when it fails | 401   | 403                                  |

A building analogy: showing your ID at reception is authentication. Your key card opening only some doors is authorization.

### Storing passwords safely

Passwords are **never** stored as plain text. The project stores a **hash**: the result of a one-way function. You can compute a hash from a password, but not the password from the hash.

A **salt** is a random value, different for each user, mixed into the hash. Without it, two users with the same password would have the same hash, and attackers could use precomputed tables.

On sign-up:

```ts
const salt = randomBytes(16).toString("hex");              // random per user
const hashedPassword = scryptSync(password, salt, 64).toString("hex");
// save hashedPassword and salt
```

`scrypt` is deliberately slow and memory-hungry, which makes guessing many passwords expensive. `scryptSync` blocks Node while it runs; the asynchronous `scrypt` is better under load.

On login, the same function is run on the entered password with the stored salt, and the two hashes are compared.

Hashing is not encryption. Encryption can be reversed with a key; hashing cannot be reversed.

### JSON Web Tokens

HTTP is **stateless**: the server does not remember the previous request. After login, the client needs a way to prove who it is on each request. This project uses a **JWT**.

A JWT has three parts separated by dots:

```
header.payload.signature
```

| Part      | Contains                                                         |
| --------- | ---------------------------------------------------------------- |
| Header    | Signing algorithm (`HS256` here)                                 |
| Payload   | `{ "id": "...", "email": "...", "iat": 1700000000 }`             |
| Signature | Header and payload signed with the server's secret               |

`iat` ("issued at") is added by the library.

Important points:

- The payload is only **encoded**, not encrypted. Anyone holding the token can read it, so never put secrets in it.
- It cannot be **altered** without the secret, because the signature would no longer match.
- The server stores no session. It only checks the signature.
- Anyone who steals the token can use it, so tokens should expire.

### How this code handles authentication

```
1. createUser     ──▶  salt + hash saved in the database
2. getUserToken   ──▶  hash compared ──▶ JWT signed and returned
3. client sends the header   token: <JWT>
4. context()      ──▶  JWT.verify ──▶ { user: { id, email, iat } }
5. resolver reads context.user
```

Step 2, in `service.ts`:

```ts
if (!user) throw new Error("User Not Found");
const userHashPassword = UserService.generateHash(user.salt, password);
if (userHashPassword !== user.password) throw new Error("Incorrect Password");
return JWT.sign({ id: user.id, email: user.email }, "<secret>");
```

Step 4, in `index.ts`:

```ts
context: async ({ req }) => {
  const token = req.headers["token"];
  if (typeof token !== "string") return {};          // no token: anonymous
  try {
    const user = UserService.decodeJWTToken(token);  // verify signature
    return { user };
  } catch {
    return {};                                       // bad token: anonymous
  }
}
```

The context does not reject anonymous requests. It has to let them through, because sign-up and login must work without a token.

### How this code handles authorization

The only authorization rule is in `resolvers.ts`:

```ts
getCurrentLoggedInUer: async (_, parametrs, context) => {
  if (context && context.user) {
    return UserService.getUserbyId(context.user.id);
  }
  throw new Error("I dont know who are you");
}
```

The rule is "you must be logged in". The ID comes from the verified token, not from a query argument, so a user can only fetch their own record.

| Operation               | Who can call it  |
| ----------------------- | ---------------- |
| `createUser`            | Anyone           |
| `getUserToken`          | Anyone           |
| `getCurrentLoggedInUer` | Logged-in users  |

There are no roles (such as admin) or ownership checks yet. When you add posts, a delete mutation should check both things:

```ts
if (!context.user) throw new Error("Not logged in");                 // authentication
if (post.authorId !== context.user.id) throw new Error("Forbidden"); // authorization
```

---

## 8. Prisma

### What it is

Prisma is an **ORM** (Object-Relational Mapper): it lets you work with database rows as TypeScript objects instead of writing SQL by hand. It has three parts:

| Part           | Does                                                   |
| -------------- | ------------------------------------------------------ |
| Prisma Schema  | One file describing your models                        |
| Prisma Migrate | Turns schema changes into SQL migration files          |
| Prisma Client  | A generated, fully typed library for querying          |

### schema.prisma

```prisma
generator client {
  provider = "prisma-client-js"      // generate a JavaScript/TypeScript client
}

datasource db {
  provider = "postgresql"            // database type
  url      = env("DATABASE_URL")     // where it is, read from .env
}

model User {
  id              String  @id @default(uuid())
  firstName       String  @map("first_name")
  lastName        String?  @map("last_name")
  profileImageURL String? @map("profile_image_url")
  email           String  @unique
  password        String
  salt            String

  @@map("users")
}
```

| Syntax             | Meaning                                              |
| ------------------ | ---------------------------------------------------- |
| `model User`       | A table, and a `prismaClient.user` object in code    |
| `String?`          | Optional (the column allows `NULL`)                  |
| `@id`              | Primary key                                          |
| `@default(uuid())` | Prisma generates a random unique ID                  |
| `@unique`          | No two rows may share this value                     |
| `@map("...")`      | Column name in the database                          |
| `@@map("users")`   | Table name in the database                           |

`@map` lets the code use `firstName` (JavaScript style) while the database uses `first_name` (SQL style).

### Migrations

A **migration** is a SQL file recording one change to the database structure. They are version control for your tables. This project has three:

| Migration                          | Change                                           |
| ---------------------------------- | ------------------------------------------------ |
| `create_users_table`               | Creates `users` and the unique index on `email`  |
| `make_profile_image_optional`      | `profile_image_url` allows `NULL`                |
| `make_last_name_optional`          | `last_name` allows `NULL`                        |

The workflow when you change the schema:

```bash
# 1. edit prisma/schema.prisma
# 2. create and apply a migration, then regenerate the client
npx prisma migrate dev --name describe_the_change
```

Commit migration files to Git, and do not edit ones that have already been applied.

### Useful commands

| Command                     | Does                                              |
| --------------------------- | ------------------------------------------------- |
| `npx prisma migrate dev`    | Apply and create migrations (development)         |
| `npx prisma migrate deploy` | Apply existing migrations (production)            |
| `npx prisma generate`       | Regenerate the client                             |
| `npx prisma studio`         | Browse and edit data in the browser               |
| `npx prisma format`         | Format the schema file                            |

### Prisma Client in this code

```ts
prismaClient.user.create({ data: { firstName, email, ... } });  // INSERT
prismaClient.user.findUnique({ where: { email } });             // SELECT by email
prismaClient.user.findUnique({ where: { id } });                // SELECT by id
```

`findUnique` works only on unique fields (`id` and `email` here) and returns `null` if nothing matches. Values are sent to the database as parameters, which protects these queries against SQL injection.

If the email already exists, `create` throws because of the `@unique` rule. The code does not catch this, so the client receives Prisma's technical error message.

---

## 9. Docker

### The problem it solves

Installing PostgreSQL directly means each developer may have a different version and setup. **Docker** runs software in **containers**: isolated processes that carry everything they need.

| Term          | Meaning                                              | Analogy           |
| ------------- | ---------------------------------------------------- | ----------------- |
| Image         | Read-only template (for example `postgres`)          | A class           |
| Container     | A running instance of an image                       | An object         |
| Volume        | Storage that outlives a container                    | An external drive |
| Port mapping  | Connects a port on your machine to one in the container | A forwarding address |
| Registry      | Where images are downloaded from (Docker Hub)        | npm registry      |

Containers are lighter than virtual machines: they share the host's operating system kernel.

**Docker Compose** describes containers in a YAML file, so one command starts them all.

In this project, Docker runs **only the database**. The Node app runs directly on your machine. There is no `Dockerfile`, which is what you would write to put the app itself in a container.

---

## 10. docker-compose.yml line by line

```yaml
version: '3.4'
services:
 postgres:
  container_name: threads-db
  image: postgres
  ports:
    - 5433:5432
  volumes:
    - postgres_data:/var/lib/postgresql
  environment:
    POSTGRES_USER: postgres
    POSTGRES_DB: threads
    POSTGRES_PASSWORD: threads

volumes:
 postgres_data:
```

| Line | Meaning |
| ---- | ------- |
| `version: '3.4'` | Old file format version. Current Compose ignores it and warns that it is obsolete, so it can be deleted. |
| `services:` | The containers to run. |
| `postgres:` | Name of this service. |
| `container_name: threads-db` | Name of the container, shown by `docker ps`. |
| `image: postgres` | Official PostgreSQL image. With no tag it means `latest`; pinning one (such as `postgres:18`) avoids surprise upgrades. |
| `ports: 5433:5432` | `host:container`. Connect to **5433** on your machine; PostgreSQL listens on 5432 inside. This avoids a clash with a locally installed PostgreSQL. |
| `volumes: postgres_data:/var/lib/postgresql` | Keeps database files in a named volume, so data survives removing the container. |
| `POSTGRES_USER` | Database superuser name. |
| `POSTGRES_DB` | Database created on first start. |
| `POSTGRES_PASSWORD` | That user's password. |
| `volumes:` (bottom) | Declares the named volume. |

The `POSTGRES_*` values are applied only when the volume is empty. Changing them later has no effect on an existing database.

The connection string is built from these values:

```
postgresql://postgres:threads@localhost:5433/threads
             └user──┘ └pass─┘ └host────┘└port┘└database┘
```

### Commands

| Command                             | Does                                      |
| ----------------------------------- | ----------------------------------------- |
| `docker compose up -d`              | Start in the background                   |
| `docker compose ps`                 | Show status                               |
| `docker compose logs -f postgres`   | Follow the database logs                  |
| `docker compose stop`               | Stop, keeping the container               |
| `docker compose down`               | Remove the container, **keeping** data    |
| `docker compose down -v`            | Remove the container **and delete all data** |
| `docker exec -it threads-db psql -U postgres -d threads` | Open a SQL shell     |

---

## 11. Following one request end to end

A logged-in client asks for its profile:

```http
POST /graphql
token: eyJhbGciOi...
Content-Type: application/json

{ "query": "{ getCurrentLoggedInUer { firstName email } }" }
```

1. Express matches `/graphql`.
2. `cors()` and `express.json()` run.
3. `context()` reads the `token` header, verifies it and returns `{ user }`.
4. Apollo parses the query and validates it against the schema.
5. It calls the `Query.getCurrentLoggedInUer` resolver.
6. The resolver checks `context.user` and calls `UserService.getUserbyId`.
7. Prisma runs a `SELECT` on the `users` table.
8. The resolver returns the whole row, including `password` and `salt`.
9. GraphQL sends back **only** `firstName` and `email`. Fields outside the schema can never be requested.

---

## 12. Common errors

| Error | Likely cause and fix |
| ----- | -------------------- |
| `Can't reach database server at localhost:5433` | Database not running. Run `docker compose up -d`. |
| `Environment variable not found: DATABASE_URL` | `.env` is missing or in the wrong folder. |
| `The table public.users does not exist` | Run `npx prisma migrate dev`. |
| `Unique constraint failed on the fields: (email)` | That email is already registered. |
| `I dont know who are you` | The `token` header is missing or invalid. |
| `Cannot return null for non-nullable field User.profileImageURL` | Remove that field from your query, or fix the schema (below). |

---

## 13. What to improve next

These are good exercises, roughly in order of importance.

1. **Move the JWT secret to `.env`.** It is in the source code and Git history, so anyone who can read the repository can forge a token for any user. Use a new random value, because the old one stays in history.
2. **Expire tokens:** `JWT.sign(payload, secret, { expiresIn: "1d" })`.
3. **Fix `profileImageURL`:** remove the `!` in `typedef.ts`.
4. **Use one login error message** such as "Invalid email or password". Two different messages reveal which emails are registered.
5. **Compare hashes with `crypto.timingSafeEqual`** instead of `!==`.
6. **Validate input:** email format, password length.
7. **Handle the duplicate email error** with a readable message.
8. **Make login a mutation.** Queries may be sent as `GET` requests and cached; credentials should not be.
9. **Use the standard header** `Authorization: Bearer <token>`.
10. **Type the context** instead of using `any`.
11. **Rename** `getCurrentLoggedInUer` to `getCurrentLoggedInUser`.
12. **Add rate limiting** to login.

---

## 14. Glossary

| Term       | Meaning                                                      |
| ---------- | ------------------------------------------------------------ |
| API        | The interface one program offers to another                  |
| CORS       | Browser rules about calling a server on another origin       |
| CRUD       | Create, Read, Update, Delete                                 |
| Endpoint   | A URL the server answers on                                  |
| Hash       | One-way fingerprint of data                                  |
| Middleware | A function that processes a request before the final handler |
| ORM        | Maps database tables to objects in code                      |
| Resolver   | Function that produces the value of a GraphQL field          |
| Salt       | Random value mixed into a password hash                      |
| Schema     | The definition of the shape of data or an API                |
| UUID       | A 128-bit identifier, unique in practice                     |
