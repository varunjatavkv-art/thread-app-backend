import express from "express";
const app = express();
const PORT = process.env.PORT || 8000;
app.get("/", (req, res) => {
    res.send("Server is Up and Running");
});
app.listen(PORT, () => {
    console.log(`Server is listening to PORT:${PORT}`);
});
