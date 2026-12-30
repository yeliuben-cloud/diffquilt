// Bundle the same reviewed source files into a single offline HTML download.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const read = name => fs.readFileSync(path.join(__dirname, name), "utf8").replace(/\r\n?/g, "\n");
function build() {
  const hashes = [];
  const html = read("index.html")
    .replace('<link rel="stylesheet" href="style.css">', () => "<style>\n" + read("style.css") + "</style>")
    .replace(/<script src="([a-z]+\.js)"><\/script>/g, (_, name) => {
      const script = "\n" + read(name).replace(/<\/script/gi, "<\\/script");
      hashes.push("'sha256-" + createHash("sha256").update(script).digest("base64") + "'");
      return "<script>" + script + "</script>";
    });
  if (hashes.length !== 5 || html.includes("script src=")) throw Error("Unexpected script list");
  return html.replace("script-src 'self'", "script-src " + hashes.join(" "));
}
if (require.main === module) {
  const out = path.resolve(process.argv[2] || path.join(__dirname, "dist", "DiffQuilt.html"));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const data = build();
  fs.writeFileSync(out, data);
  console.log(createHash("sha256").update(data).digest("hex") + "  " + path.basename(out));
}
module.exports = build;
