// File routes, written the Express 4 way on purpose (see ../server.js).
const path = require("path");
const { Router } = require("express");

const fileRouter = Router();
const PUBLIC_FOLDER = path.join(__dirname, "..", "public");

// Download any file inside the public folder.
fileRouter.get("/download/*", (req, res) => {
  res.sendfile(path.join(PUBLIC_FOLDER, req.params[0]));
});

// Show a file's details. The extension is optional: /readme or /readme.txt
fileRouter.get("/info/:name.:ext?", (req, res) => {
  res.json({ name: req.params.name, ext: req.params.ext });
});

// After an upload, send the user back to the page they came from.
fileRouter.post("/upload", (req, res) => {
  res.redirect("back");
});

module.exports = fileRouter;
