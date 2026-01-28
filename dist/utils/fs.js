"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pathExists = pathExists;
exports.readFileLimited = readFileLimited;
exports.writeFileEnsured = writeFileEnsured;
exports.toPosix = toPosix;
const fs_1 = require("fs");
const path_1 = __importDefault(require("path"));
async function pathExists(p) {
    try {
        await fs_1.promises.access(p);
        return true;
    }
    catch {
        return false;
    }
}
async function readFileLimited(filePath, maxBytes) {
    try {
        const stat = await fs_1.promises.stat(filePath);
        if (!stat.isFile())
            return null;
        if (stat.size > maxBytes)
            return null;
        return await fs_1.promises.readFile(filePath, "utf8");
    }
    catch {
        return null;
    }
}
async function writeFileEnsured(filePath, content) {
    await fs_1.promises.mkdir(path_1.default.dirname(filePath), { recursive: true });
    await fs_1.promises.writeFile(filePath, content, "utf8");
}
function toPosix(p) {
    return p.split(path_1.default.sep).join("/");
}
