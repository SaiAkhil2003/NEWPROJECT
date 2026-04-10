const fs = require("node:fs");
const path = require("node:path");

function getDataDirectory() {
  return process.env.CAREMINUTES_DATA_DIR
    ? path.resolve(process.env.CAREMINUTES_DATA_DIR)
    : path.resolve(__dirname, "../../data");
}

function ensureDataDirectory() {
  fs.mkdirSync(getDataDirectory(), {
    recursive: true
  });
}

function getStoreFilePath(fileName) {
  ensureDataDirectory();
  return path.join(getDataDirectory(), fileName);
}

function readStore(fileName, fallbackValue) {
  const filePath = getStoreFilePath(fileName);
  if (!fs.existsSync(filePath)) {
    return cloneValue(fallbackValue);
  }

  const raw = fs.readFileSync(filePath, "utf8");
  if (!raw.trim()) {
    return cloneValue(fallbackValue);
  }

  return JSON.parse(raw);
}

function writeStore(fileName, value) {
  const filePath = getStoreFilePath(fileName);
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function deleteStore(fileName) {
  const filePath = getStoreFilePath(fileName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

function cloneValue(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

module.exports = {
  deleteStore,
  getDataDirectory,
  readStore,
  writeStore
};
