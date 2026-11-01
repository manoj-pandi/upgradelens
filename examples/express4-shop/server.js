// A small Express 4 shop API, written the OLD way on purpose.
// UpgradeLens's "Try an example" button scans this folder, so please don't upgrade it.
// It is never run; it only exists to be read by the scanner.
const express = require("express");
const cache = require("./lib/cache");
const productRouter = require("./routes/products");
const fileRouter = require("./routes/files");

const app = express();

app.use(express.json());
app.use(express.urlencoded());

app.use("/products", productRouter);
app.use("/files", fileRouter);

// Clear the cache. cache.del() is our own helper, not Express, so it is fine.
app.del("/cache", (req, res) => {
  cache.del("products");
  res.send(204);
});

app.get("*", (req, res) => {
  res.send("Page not found", 404);
});

app.listen(3000);
