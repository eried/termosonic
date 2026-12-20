// The package for the Microsoft Store: npx electron-builder --config store.config.js --publish never (after npm run helper)
// Name and publisher are given by Partner Center, under Product management, View app identity details. They go into store/identity.json:
// { "identityName": "...", "publisher": "CN=...", "publisherDisplayName": "..." }. Until then the package is only good for tests on this PC.
const fs = require("node:fs"), path = require("node:path"), own = require("./package.json"), file = path.join(__dirname, "store", "identity.json");
const identity = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { identityName: "Termosonic.Test", publisher: "CN=Termosonic Test", publisherDisplayName: "Termosonic test" };
const [a, b, c] = own.version.split(".").map(Number);
module.exports = {
  ...own.build,
  directories: { output: "build/store", buildResources: "store" },
  extraMetadata: { version: `1.0.${a * 10000 + b * 100 + c}` }, // the Store takes no version that starts with 0. The same number as on Google Play, so it always grows
  icon: path.join(__dirname, "icon.png"),
  win: { target: [{ target: "appx", arch: ["x64"] }], icon: path.join(__dirname, "icon.ico") },
  appx: { ...identity, applicationId: "Termosonic", displayName: "Termosonic", backgroundColor: "#0b0d0e", languages: ["en-US"], minVersion: "10.0.17763.0", maxVersionTested: "10.0.26100.0" },
};
