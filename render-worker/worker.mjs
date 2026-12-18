#!/usr/bin/env node
// Placeholder entry: the real worker lands in the next commit of this branch. Answers /healthz so the image can be deployed.
import {createServer} from "node:http";
createServer((req, res) => { res.writeHead(200, {"Content-Type": "text/plain"}); res.end("ark-render " + (process.env.GIT_SHA ?? "") + "\n"); }).listen(Number(process.env.PORT) || 8080);
