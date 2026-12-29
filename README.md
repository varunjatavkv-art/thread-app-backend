# thread-app-backend

The backend for a Threads-style app. It is a GraphQL API with user sign-up, login and JWT authentication, backed by PostgreSQL.

For a detailed explanation of the concepts and the code, see [Learning.md](Learning.md).

## Features

- Create a user account (password stored as a salted `scrypt` hash)
- Log in with email and password to get a JSON Web Token (JWT)
- Fetch the currently logged-in user using that token

Posts, threads, follows and similar features are not built yet.

## Tech stack

| Area            | Tool                      |
| --------------- | ------------------------- |
| Language        | TypeScript (ES modules)   |
| HTTP server     | Express 5                 |
| API             | GraphQL (Apollo Server)   |
| Database        | PostgreSQL                |
| ORM             | Prisma 5                  |
| Authentication  | jsonwebtoken, Node crypto |
| Local database  | Docker Compose            |

## Getting started

### Prerequisites

- Node.js 22 (the version used during development)
- Docker with Docker Compose

### 1. Install dependencies

```bash
git clone https://github.com/varunjatavkv-art/thread-app-backend.git
cd thread-app-backend
npm install
```

### 2. Create a `.env` file

In the project root:

```env
PORT=8000
DATABASE_URL="postgresql://postgres:threads@localhost:5433/threads"
```

The database values match [docker-compose.yml](docker-compose.yml). They are for local development only.

### 3. Start PostgreSQL

```bash
docker compose up -d
```

### 4. Create the tables

```bash
npx prisma migrate dev
```

This applies the migrations in [prisma/migrations](prisma/migrations) and generates the Prisma client.

### 5. Run the server

```bash
npm run dev
```

The server recompiles and restarts when you change a file.

- Health check: `http://localhost:8000/`
- GraphQL endpoint and Apollo Sandbox: `http://localhost:8000/graphql`

## Scripts

| Command       | What it does                                        |
| ------------- | --------------------------------------------------- |
| `npm run dev` | Compiles in watch mode and restarts on every change |
| `npx tsc`     | Compiles `src/` into `build/`                       |
| `npm start`   | Runs the compiled server (compile first)            |

## API

All operations go to `POST /graphql`.

### Create a user

```graphql
mutation {
  createUser(
    firstName: "Asha"
    lastName: "Rao"
    email: "asha@example.com"
    password: "secret123"
  )
}
```

Returns the new user's ID. `lastName` is optional.

### Log in

```graphql
query {
  getUserToken(email: "asha@example.com", password: "secret123")
}
```

Returns a JWT.

### Get the current user

Send the token in an HTTP header named `token` (not `Authorization`, and without a `Bearer` prefix):

```json
{ "token": "<your JWT>" }
```

```graphql
query {
  getCurrentLoggedInUer {
    id
    firstName
    lastName
    email
  }
}
```

The operation name is currently spelled `getCurrentLoggedInUer` in the code.

## Project structure

```
.
├── docker-compose.yml        # Local PostgreSQL
├── prisma/
│   ├── schema.prisma         # Database models
│   └── migrations/           # SQL migration history
└── src/
    ├── index.ts              # Express server and request context
    ├── lib/db.ts             # Prisma client
    └── graphql/
        ├── index.ts          # Builds the Apollo Server
        └── user/             # User module
            ├── index.ts      # Bundles the module
            ├── typedef.ts    # GraphQL types
            ├── queries.ts    # Query signatures
            ├── mutations.ts  # Mutation signatures
            ├── resolvers.ts  # Request handlers
            └── service.ts    # Business logic
```

## Known limitations

This is a learning project and is not ready for production:

- The JWT secret is hard-coded in [service.ts](src/graphql/user/service.ts). It should come from an environment variable.
- Tokens never expire.
- Requesting `profileImageURL` fails for users without an image, because the GraphQL type says it is required and the database allows it to be empty.
- There is no input validation or rate limiting.

See [Learning.md](Learning.md#13-what-to-improve-next) for how to fix these.
